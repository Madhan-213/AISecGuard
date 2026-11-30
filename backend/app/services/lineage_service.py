"""
AISecGuard — Data lineage engine (Week 8)

Artifacts are linked parent → child (dataset → model, model → fine-tuned model,
dataset → derived dataset, dependency manifest → model). The links form a
directed acyclic graph that the scan pipeline uses for two checks:

  LIN-001   an upstream artifact is quarantined or was scanned HIGH/CRITICAL
  DATA-012  a derived dataset added or removed columns compared with its parent
  DATA-013  a derived dataset's row count changed by more than half
  DATA-014  a label-like column's class distribution shifted (possible poisoning)
"""

from __future__ import annotations

from collections import deque
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.dependencies import LOCAL_ANALYST_ID
from app.models.artifact import Artifact
from app.models.enums import (
    ArtifactStatus,
    ArtifactType,
    FindingSeverity,
    FindingType,
    InvestigationStatus,
    RiskLevel,
    UserRole,
)
from app.models.finding import Finding
from app.models.lineage import LineageEdge, LineageRelation
from app.models.user import User
from app.utils.datetime_utils import utc_isoformat
from app.scanners.base import Finding as ScannerFinding
from app.services import signing_service
from app.services.queries import baseline_provenance, latest_completed_scan, plain

# relation → (parent type, child type)
ALLOWED_RELATIONS: dict[LineageRelation, tuple[ArtifactType, ArtifactType]] = {
    LineageRelation.DERIVED_FROM: (ArtifactType.DATASET, ArtifactType.DATASET),
    LineageRelation.TRAINED_ON: (ArtifactType.DATASET, ArtifactType.MODEL),
    LineageRelation.FINE_TUNED_FROM: (ArtifactType.MODEL, ArtifactType.MODEL),
    LineageRelation.DEPENDS_ON: (ArtifactType.DEPENDENCY, ArtifactType.MODEL),
}

MAX_GRAPH_NODES = 50
MAX_UPSTREAM_DEPTH = 5
ROW_CHANGE_THRESHOLD = 0.5      # DATA-013: more than 50 % more or fewer rows
LABEL_SHIFT_THRESHOLD = 0.2     # DATA-014: total variation distance between class distributions
_RISKY_LEVELS = {RiskLevel.HIGH.value, RiskLevel.CRITICAL.value}


class LineageError(ValueError):
    """A link request that breaks a lineage rule (wrong types, cycle, self-link)."""


# ---------------------------------------------------------------------------
# Graph
# ---------------------------------------------------------------------------

def parents_of(db: Session, artifact_id: str) -> list[LineageEdge]:
    return db.query(LineageEdge).filter(LineageEdge.child_id == artifact_id).all()


def children_of(db: Session, artifact_id: str) -> list[LineageEdge]:
    return db.query(LineageEdge).filter(LineageEdge.parent_id == artifact_id).all()


def _reachable(db: Session, start_id: str, downstream: bool, limit: int = MAX_GRAPH_NODES) -> list[LineageEdge]:
    """Breadth-first walk; returns the edges visited."""
    seen, edges, queue = {start_id}, [], deque([start_id])
    while queue and len(seen) < limit:
        current = queue.popleft()
        for edge in (children_of(db, current) if downstream else parents_of(db, current)):
            edges.append(edge)
            nxt = edge.child_id if downstream else edge.parent_id
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return edges


def validate_link(db: Session, parent: Artifact, child: Artifact, relation: LineageRelation) -> None:
    if parent.id == child.id:
        raise LineageError("An artifact cannot be linked to itself.")
    parent_type, child_type = ALLOWED_RELATIONS[relation]
    if (parent.artifact_type, child.artifact_type) != (parent_type.value, child_type.value):
        raise LineageError(
            f"{relation.value} links a {parent_type.value} (parent) to a {child_type.value} (child); "
            f"got {plain(parent.artifact_type)} → {plain(child.artifact_type)}."
        )
    downstream_of_child = {e.child_id for e in _reachable(db, child.id, downstream=True)}
    if parent.id in downstream_of_child:
        raise LineageError("This link would create a cycle: the parent is already downstream of the child.")


_RESOLVED_INV_STATES = {
    InvestigationStatus.RESOLVED.value,
    InvestigationStatus.FALSE_POSITIVE.value,
}
_INTEGRITY_FAIL_RULES = {"PROV-002", "PROV-003"}


def _node(db: Session, artifact: Artifact) -> dict:
    scan = latest_completed_scan(db, artifact.id)
    prov = baseline_provenance(db, artifact.id)
    sig_info = signing_service.verify_artifact(db, artifact)
    signed_valid = bool(sig_info.get("signed") and sig_info.get("valid"))
    sig_record = sig_info.get("signature")

    findings_payload: list[dict] = []
    integrity_finding_failed = False
    if scan:
        scan_findings = db.execute(
            select(Finding)
            .options(joinedload(Finding.investigation))
            .where(Finding.scan_id == scan.id)
        ).scalars().all()
        for f in scan_findings:
            inv_status = f.investigation_status
            findings_payload.append({
                "id": f.id,
                "rule_id": f.rule_id,
                "severity": plain(f.severity),
                "finding_type": plain(f.finding_type),
                "title": f.title,
                "investigation_status": inv_status,
            })
            if (f.rule_id or "") in _INTEGRITY_FAIL_RULES or (
                plain(f.finding_type) == FindingType.INTEGRITY_VIOLATION.value
                and "mismatch" in (f.title or "").lower()
            ):
                integrity_finding_failed = True

    expected_sha256 = prov.expected_sha256 if prov else None
    expected_matches = (
        expected_sha256.lower() == artifact.sha256.lower()
        if (expected_sha256 and artifact.sha256)
        else None
    )
    signature_invalid = bool(sig_info.get("signed") and not sig_info.get("valid"))
    integrity_failed = bool(
        integrity_finding_failed or (expected_matches is False) or signature_invalid
    )
    has_provenance = prov is not None
    missing_provenance = (prov is None) or (
        not (prov.source_url and prov.source_url.strip()) and not expected_sha256
    )

    if integrity_failed:
        integrity_status = "FAILED"
    elif signed_valid or expected_matches is True:
        integrity_status = "VERIFIED"
    elif missing_provenance:
        integrity_status = "MISSING_PROVENANCE"
    else:
        integrity_status = "RECORDED"

    unresolved_count = sum(
        1 for f in findings_payload if f["investigation_status"] not in _RESOLVED_INV_STATES
    )
    crit_high_count = sum(
        1 for f in findings_payload if f["severity"] in _RISKY_LEVELS
    )

    return {
        "id": artifact.id,
        "name": artifact.original_filename,
        "artifact_type": plain(artifact.artifact_type),
        "status": plain(artifact.status),
        "sha256": artifact.sha256,
        "file_size": artifact.file_size,
        "file_extension": artifact.file_extension,
        "uploaded_at": utc_isoformat(artifact.uploaded_at),
        "risk_level": plain(scan.risk_level) if scan else None,
        "risk_score": scan.risk_score if scan else None,
        "latest_scan_id": scan.id if scan else None,
        "scan_status": plain(scan.status) if scan else None,
        "last_scanned_at": utc_isoformat(scan.completed_at) if scan else None,
        "signed": signed_valid,
        "signature_present": bool(sig_info.get("signed")),
        "signature_valid": sig_info.get("valid") if sig_info.get("signed") else None,
        "signed_by": sig_record.signed_by if sig_record else None,
        "has_provenance": has_provenance,
        "source_url": prov.source_url if prov else None,
        "expected_sha256": expected_sha256,
        "expected_hash_matches": expected_matches,
        "missing_provenance": missing_provenance,
        "integrity_failed": integrity_failed,
        "integrity_status": integrity_status,
        "findings_count": len(findings_payload),
        "unresolved_findings_count": unresolved_count,
        "critical_high_count": crit_high_count,
        "findings": findings_payload,
    }


def _edge(edge: LineageEdge) -> dict:
    return {
        "id": edge.id,
        "parent_id": edge.parent_id,
        "child_id": edge.child_id,
        "relation": edge.relation,
        "note": edge.note,
        "created_by": edge.created_by,
        "created_at": edge.created_at,
    }


def _graph_summary(nodes: list[dict], edges: list[dict]) -> dict:
    return {
        "total_artifacts": len(nodes),
        "total_relationships": len(edges),
        "models": sum(1 for n in nodes if n["artifact_type"] == ArtifactType.MODEL.value),
        "datasets": sum(1 for n in nodes if n["artifact_type"] == ArtifactType.DATASET.value),
        "dependencies": sum(1 for n in nodes if n["artifact_type"] == ArtifactType.DEPENDENCY.value),
        "artifacts_with_findings": sum(1 for n in nodes if n.get("findings_count", 0) > 0),
        "unresolved_finding_artifacts": sum(1 for n in nodes if n.get("unresolved_findings_count", 0) > 0),
        "high_critical_artifacts": sum(1 for n in nodes if n.get("risk_level") in _RISKY_LEVELS),
        "quarantined_artifacts": sum(1 for n in nodes if n.get("status") == ArtifactStatus.QUARANTINED.value),
        "integrity_failed_artifacts": sum(1 for n in nodes if n.get("integrity_failed")),
        "missing_provenance_artifacts": sum(1 for n in nodes if n.get("missing_provenance")),
    }


def lineage_graph(db: Session, artifact: Artifact) -> dict:
    edges = {e.id: e for e in _reachable(db, artifact.id, downstream=False) + _reachable(db, artifact.id, downstream=True)}
    node_ids = {artifact.id} | {e.parent_id for e in edges.values()} | {e.child_id for e in edges.values()}
    nodes = [_node(db, a) for a in db.query(Artifact).filter(Artifact.id.in_(node_ids)).all()]
    edge_dicts = [_edge(e) for e in edges.values()]
    return {
        "root_id": artifact.id,
        "nodes": nodes,
        "edges": edge_dicts,
        "summary": _graph_summary(nodes, edge_dicts),
    }


def global_lineage_graph(
    db: Session,
    current_user: User,
    *,
    include_isolated: bool = False,
) -> dict:
    """Return full supply-chain graph across permitted artifacts for global visualization."""
    privileged_roles = {UserRole.ADMIN.value, UserRole.SUPER_ADMIN.value, UserRole.AUDITOR.value}
    art_query = db.query(Artifact)
    if current_user and current_user.id != LOCAL_ANALYST_ID and current_user.role not in privileged_roles:
        art_query = art_query.filter((Artifact.user_id == current_user.id) | (Artifact.user_id.is_(None)))
    permitted_artifacts = art_query.order_by(Artifact.uploaded_at.desc()).limit(120).all()
    permitted_ids = {a.id for a in permitted_artifacts}

    all_edges = (
        db.query(LineageEdge)
        .filter(LineageEdge.parent_id.in_(permitted_ids), LineageEdge.child_id.in_(permitted_ids))
        .order_by(LineageEdge.created_at.asc())
        .all()
        if permitted_ids
        else []
    )
    connected_ids = {e.parent_id for e in all_edges} | {e.child_id for e in all_edges}
    target_artifacts = (
        permitted_artifacts
        if include_isolated
        else [a for a in permitted_artifacts if a.id in connected_ids]
    )
    nodes = [_node(db, a) for a in target_artifacts]
    edge_dicts = [_edge(e) for e in all_edges]
    return {
        "root_id": target_artifacts[0].id if target_artifacts else None,
        "nodes": nodes,
        "edges": edge_dicts,
        "summary": _graph_summary(nodes, edge_dicts),
    }


# ---------------------------------------------------------------------------
# Scan-time checks
# ---------------------------------------------------------------------------

def _upstream_risk(db: Session, artifact: Artifact) -> list[ScannerFinding]:
    risky = []
    seen = {artifact.id}
    frontier = [artifact.id]
    for depth in range(1, MAX_UPSTREAM_DEPTH + 1):
        next_frontier = []
        for current in frontier:
            for edge in parents_of(db, current):
                if edge.parent_id in seen:
                    continue
                seen.add(edge.parent_id)
                next_frontier.append(edge.parent_id)
                parent = db.get(Artifact, edge.parent_id)
                if parent is None:
                    continue
                scan = latest_completed_scan(db, parent.id)
                if parent.status == ArtifactStatus.QUARANTINED.value:
                    risky.append(f"{parent.original_filename} ({edge.relation}, {depth} hop(s) up): QUARANTINED")
                elif scan and scan.risk_level in _RISKY_LEVELS:
                    risky.append(f"{parent.original_filename} ({edge.relation}, {depth} hop(s) up): risk {plain(scan.risk_level)}")
        frontier = next_frontier
    if not risky:
        return []
    return [ScannerFinding(
        rule_id="LIN-001",
        finding_type=FindingType.UPSTREAM_RISK,
        severity=FindingSeverity.HIGH,
        title="Built from a quarantined or high-risk upstream artifact",
        description=(
            "At least one artifact this one was trained on, fine-tuned from or derived from is "
            "quarantined or scored HIGH/CRITICAL. Problems in upstream data or models carry into "
            "everything built from them."
        ),
        evidence="\n".join(risky[:10]),
        recommendation=(
            "Review the upstream artifacts first. Retrain or rebuild from clean inputs before "
            "approving this artifact."
        ),
    )]


def _label_columns(df) -> list:
    limit = max(10, len(df) * 0.05)
    cols = []
    for col in df.columns:
        try:
            if 2 <= df[col].nunique() <= limit:
                cols.append(col)
        except Exception:
            continue
    return cols


def _distribution(series) -> dict[str, float]:
    return {str(k): float(v) for k, v in series.value_counts(normalize=True).items()}


def diff_datasets(parent_path: Path, child_path: Path, parent_name: str) -> list[ScannerFinding]:
    from app.scanners.dataset_scanner import read_dataset

    parent_df, child_df = read_dataset(parent_path), read_dataset(child_path)
    findings: list[ScannerFinding] = []

    parent_cols, child_cols = set(map(str, parent_df.columns)), set(map(str, child_df.columns))
    added, removed = sorted(child_cols - parent_cols), sorted(parent_cols - child_cols)
    if added or removed:
        findings.append(ScannerFinding(
            rule_id="DATA-012",
            finding_type=FindingType.STRUCTURAL_ANOMALY,
            severity=FindingSeverity.MEDIUM,
            title="Schema changed from the parent dataset",
            description=f"Columns were added or removed compared with '{parent_name}'.",
            evidence=f"Added: {', '.join(added) or 'none'}\nRemoved: {', '.join(removed) or 'none'}",
            recommendation="Confirm the schema change was intended and documented in the transformation note.",
        ))

    if len(parent_df) and abs(len(child_df) - len(parent_df)) / len(parent_df) > ROW_CHANGE_THRESHOLD:
        findings.append(ScannerFinding(
            rule_id="DATA-013",
            finding_type=FindingType.STRUCTURAL_ANOMALY,
            severity=FindingSeverity.LOW,
            title="Row count changed sharply from the parent dataset",
            description=f"The row count changed by more than {int(ROW_CHANGE_THRESHOLD * 100)}% compared with '{parent_name}'.",
            evidence=f"Parent rows: {len(parent_df)}\nThis version: {len(child_df)}",
            recommendation="Check that rows were not dropped or injected unintentionally.",
        ))

    common = [c for c in _label_columns(child_df) if c in set(_label_columns(parent_df))]
    for col in common[:3]:
        before, after = _distribution(parent_df[col]), _distribution(child_df[col])
        tvd = 0.5 * sum(abs(before.get(k, 0.0) - after.get(k, 0.0)) for k in set(before) | set(after))
        if tvd >= LABEL_SHIFT_THRESHOLD:
            fmt = lambda d: ", ".join(f"{k}={v:.0%}" for k, v in sorted(d.items()))  # noqa: E731
            findings.append(ScannerFinding(
                rule_id="DATA-014",
                finding_type=FindingType.DATA_POISONING_INDICATOR,
                severity=FindingSeverity.MEDIUM,
                title=f"Class distribution shifted in column '{col}'",
                description=(
                    f"The distribution of '{col}' moved by {tvd:.0%} (total variation distance) compared with "
                    f"'{parent_name}'. Label flipping or targeted row injection produce exactly this signal."
                ),
                evidence=f"Column: {col}\nParent: {fmt(before)}\nThis version: {fmt(after)}\nShift: {tvd:.2f}",
                recommendation="Compare the changed rows with the parent and confirm every relabelling was intended.",
            ))
    return findings


def run_lineage_checks(db: Session, artifact: Artifact, storage_path: Path) -> list[ScannerFinding]:
    findings = _upstream_risk(db, artifact)
    if artifact.artifact_type == ArtifactType.DATASET.value:
        for edge in parents_of(db, artifact.id)[:3]:
            if edge.relation != LineageRelation.DERIVED_FROM.value:
                continue
            parent = db.get(Artifact, edge.parent_id)
            if parent is None or not Path(parent.storage_path).exists():
                continue
            try:
                findings.extend(diff_datasets(Path(parent.storage_path), storage_path, parent.original_filename))
            except Exception:
                continue  # an unreadable parent is reported by its own scan, not here
    return findings
