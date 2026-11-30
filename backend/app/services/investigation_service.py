"""
AISecGuard — Investigation Workspace Business Logic (Phase 1)
Connects individual security findings to scan context, artifact metadata,
technical evidence parsing, persisted workflow state, chronological analyst
notes, remediation tracking backed by real re-scans, and timeline events.
"""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import BackgroundTasks, HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.dependencies import assert_resource_access
from app.models.activity_log import ActivityLog
from app.models.artifact import Artifact
from app.models.enums import (
    InvestigationStatus,
    RemediationStatus,
    RiskLevel,
    ScanStatus,
    UserRole,
    VerificationStatus,
)
from app.models.finding import Finding
from app.models.investigation import (
    FindingInvestigation,
    InvestigationEvent,
    InvestigationNote,
)
from app.models.quarantine_event import QuarantineEvent
from app.models.scan import Scan
from app.models.user import User
from app.schemas.investigation import (
    InvestigationArtifactSummary,
    InvestigationFindingDetail,
    InvestigationNoteCreate,
    InvestigationNoteResponse,
    InvestigationProvenanceSummary,
    InvestigationScanSummary,
    InvestigationStateResponse,
    InvestigationStatusUpdate,
    InvestigationTimelineEventResponse,
    InvestigationWorkspaceResponse,
    RemediationUpdate,
    TechnicalEvidenceContext,
    VerificationRequestResponse,
)
from app.services import lineage_service, queries, scan_service, signing_service

_SHA256_RE = re.compile(r"\b[a-fA-F0-9]{64}\b")
_DUPLICATE_NOTE_WINDOW = timedelta(seconds=30)


def _utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Normalize SQLite naive datetimes and aware datetimes to UTC for comparisons."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _actor_name(user: User) -> str:
    return (user.full_name or "").strip() or user.email or "Security Analyst"


def _safe_file_reference(artifact: Artifact) -> str:
    """Expose only a safe logical storage reference, never host-root internals."""
    safe_name = artifact.filename or Path(artifact.storage_path).name
    prefix = "uploads/quarantine" if "quarantine" in (artifact.storage_path or "").replace("\\", "/") else "uploads"
    return f"{prefix}/{safe_name}"


def _load_finding_bundle(
    db: Session,
    finding_id: str,
    current_user: User,
    *,
    allow_auditor: bool = True,
    action: str = "view",
) -> tuple[Finding, Scan, Artifact]:
    """Load finding + scan + artifact and enforce ownership & RBAC checks."""
    finding = db.execute(
        select(Finding)
        .options(joinedload(Finding.investigation))
        .where(Finding.id == finding_id)
    ).scalar_one_or_none()
    if finding is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Finding not found: {finding_id}",
        )

    scan = db.get(Scan, finding.scan_id) if finding.scan_id else None
    if scan is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Originating scan not found for finding: {finding_id}",
        )

    artifact = db.get(Artifact, scan.artifact_id) if scan.artifact_id else None
    if artifact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Affected artifact not found for finding: {finding_id}",
        )

    owner_id = scan.user_id if scan.user_id is not None else artifact.user_id
    assert_resource_access(current_user, owner_id, allow_auditor=allow_auditor, action=action)
    return finding, scan, artifact


def _record_event(
    db: Session,
    *,
    finding_id: str,
    investigation_id: str,
    event_type: str,
    title: str,
    details: Optional[str],
    actor: Optional[User],
    timestamp: Optional[datetime] = None,
) -> InvestigationEvent:
    ev = InvestigationEvent(
        finding_id=finding_id,
        investigation_id=investigation_id,
        event_type=event_type,
        title=title,
        details=details,
        actor_user_id=actor.id if actor else None,
        actor_name=_actor_name(actor) if actor else "System Engine",
        actor_email=actor.email if actor else None,
        created_at=timestamp or datetime.now(timezone.utc),
    )
    db.add(ev)
    return ev


def _record_activity(
    db: Session,
    *,
    actor: User,
    action: str,
    finding_id: str,
    details: str,
) -> None:
    db.add(
        ActivityLog(
            user_id=actor.id,
            user_email=actor.email,
            action=action,
            entity_type="FINDING",
            entity_id=finding_id,
            details=details,
        )
    )


def _get_or_create_investigation(
    db: Session,
    finding: Finding,
    current_user: User,
    *,
    create_if_missing: bool = True,
) -> tuple[FindingInvestigation, bool]:
    """
    Fetch existing FindingInvestigation or create one when opened by a mutating role.
    Returns (investigation_or_transient, was_created).
    """
    if finding.investigation is not None:
        return finding.investigation, False

    now = datetime.now(timezone.utc)
    if not create_if_missing or current_user.role == UserRole.AUDITOR.value:
        transient = FindingInvestigation(
            id=None,
            finding_id=finding.id,
            status=InvestigationStatus.OPEN.value,
            remediation_status=RemediationStatus.NOT_STARTED.value,
            verification_status=VerificationStatus.UNVERIFIED.value,
            opened_at=None,
            updated_at=now,
        )
        return transient, False

    inv = FindingInvestigation(
        id=str(uuid.uuid4()),
        finding_id=finding.id,
        status=InvestigationStatus.OPEN.value,
        remediation_status=RemediationStatus.NOT_STARTED.value,
        verification_status=VerificationStatus.UNVERIFIED.value,
        opened_by_user_id=current_user.id,
        opened_by_email=current_user.email,
        updated_by_user_id=current_user.id,
        updated_by_email=current_user.email,
        opened_at=now,
        created_at=now,
        updated_at=now,
    )
    db.add(inv)
    db.flush()
    _record_event(
        db,
        finding_id=finding.id,
        investigation_id=inv.id,
        event_type="INVESTIGATION_OPENED",
        title="Investigation opened",
        details=f"Investigation workspace opened for rule {finding.rule_id or finding.finding_type}.",
        actor=current_user,
        timestamp=now,
    )
    return inv, True


def _finding_still_present(target_scan: Scan, original_finding: Finding) -> bool:
    """Match findings across scans by rule_id + title (or normalized rule_id fallback)."""
    orig_rule = (original_finding.rule_id or "").strip()
    orig_title = (original_finding.title or "").strip().lower()
    for candidate in target_scan.findings:
        cand_rule = (candidate.rule_id or "").strip()
        cand_title = (candidate.title or "").strip().lower()
        if orig_rule and cand_rule == orig_rule:
            if not orig_title or cand_title == orig_title or orig_title in cand_title or cand_title in orig_title:
                return True
        if not orig_rule and cand_title == orig_title:
            return True
    return False


def _sync_verification_from_scans(
    db: Session,
    *,
    finding: Finding,
    investigation: FindingInvestigation,
    origin_scan: Scan,
    artifact: Artifact,
) -> bool:
    """
    Evaluate real subsequent COMPLETED scans on this artifact to derive actual
    verification state. Never marks VERIFIED without a real completed follow-up scan.
    """
    if not investigation.id:
        return False

    newer_scan: Optional[Scan] = None
    if investigation.verification_scan_id:
        candidate = db.execute(
            select(Scan)
            .options(joinedload(Scan.findings))
            .where(Scan.id == investigation.verification_scan_id)
        ).unique().scalar_one_or_none()
        if candidate and candidate.artifact_id == artifact.id:
            if candidate.status == ScanStatus.COMPLETED.value:
                newer_scan = candidate
            elif candidate.status == ScanStatus.FAILED.value:
                if investigation.verification_status == VerificationStatus.PENDING_RESCAN.value:
                    investigation.verification_status = VerificationStatus.UNVERIFIED.value
                    return True
                return False
            else:
                return False

    if newer_scan is None:
        cutoff = _utc(investigation.remediation_updated_at or origin_scan.completed_at or finding.created_at)
        candidates = db.execute(
            select(Scan)
            .options(joinedload(Scan.findings))
            .where(
                Scan.artifact_id == artifact.id,
                Scan.id != origin_scan.id,
                Scan.status == ScanStatus.COMPLETED.value,
            )
            .order_by(desc(Scan.completed_at))
        ).unique().scalars().all()
        for c in candidates:
            c_time = _utc(c.completed_at or c.started_at)
            if c_time and cutoff and c_time > cutoff:
                newer_scan = c
                break

    if newer_scan is None:
        return False

    still_detected = _finding_still_present(newer_scan, finding)
    next_status = (
        VerificationStatus.STILL_DETECTED.value
        if still_detected
        else VerificationStatus.VERIFIED.value
    )
    verified_ts = _utc(newer_scan.completed_at) or datetime.now(timezone.utc)

    changed = (
        investigation.verification_status != next_status
        or investigation.verification_scan_id != newer_scan.id
    )
    if not changed:
        return False

    investigation.verification_status = next_status
    investigation.verification_scan_id = newer_scan.id
    investigation.verified_at = verified_ts
    investigation.updated_at = datetime.now(timezone.utc)

    event_marker = f"scan {newer_scan.id[:8]}"
    already_logged = db.execute(
        select(InvestigationEvent.id).where(
            InvestigationEvent.investigation_id == investigation.id,
            InvestigationEvent.event_type == "VERIFICATION_COMPLETED",
            InvestigationEvent.details.ilike(f"%{event_marker}%"),
        )
    ).first()
    if not already_logged:
        summary_text = (
            f"Verification scan {newer_scan.id[:8]} completed: finding STILL DETECTED ({finding.rule_id or finding.title})."
            if still_detected
            else f"Verification scan {newer_scan.id[:8]} completed: finding no longer detected (VERIFIED)."
        )
        _record_event(
            db,
            finding_id=finding.id,
            investigation_id=investigation.id,
            event_type="VERIFICATION_COMPLETED",
            title="Verification completed",
            details=summary_text,
            actor=None,
            timestamp=verified_ts,
        )
    return True


def build_evidence_context(finding: Finding, artifact: Artifact, scan: Scan) -> TechnicalEvidenceContext:
    """Safely structure raw finding evidence without ever executing/deserializing bytes."""
    raw = (finding.evidence or "").strip()
    hashes: list[str] = []
    if artifact.sha256:
        hashes.append(artifact.sha256)
    for found_hash in _SHA256_RE.findall(raw):
        if found_hash.lower() not in {h.lower() for h in hashes}:
            hashes.append(found_hash)

    parsed_json = None
    formatted = None
    evidence_format = "none"
    affected_component = artifact.original_filename

    if raw:
        try:
            parsed_json = json.loads(raw)
            formatted = json.dumps(parsed_json, indent=2, ensure_ascii=False)
            evidence_format = "json"
            if isinstance(parsed_json, dict):
                for key in ("package", "column", "module", "callable", "node", "file", "path", "component"):
                    val = parsed_json.get(key)
                    if isinstance(val, str) and val.strip():
                        affected_component = val.strip()
                        break
        except (ValueError, TypeError):
            formatted = raw
            evidence_format = "text"

    metadata: dict[str, str] = {
        "rule_id": finding.rule_id or "N/A",
        "finding_type": str(finding.finding_type),
        "severity": str(finding.severity),
        "scanner_type": str(scan.scan_type),
        "artifact_extension": artifact.file_extension,
    }
    if not raw:
        summary = "No raw technical snippet was emitted by the scanner for this rule."
    else:
        first_line = raw.splitlines()[0]
        summary = first_line[:220] + ("…" if len(first_line) > 220 else "")

    return TechnicalEvidenceContext(
        has_evidence=bool(raw),
        evidence_format=evidence_format,
        formatted_evidence=formatted,
        parsed_json=parsed_json,
        summary=summary,
        affected_component=affected_component,
        safe_file_reference=_safe_file_reference(artifact),
        scanner_rule=finding.rule_id or str(finding.finding_type),
        hashes=hashes,
        metadata=metadata,
    )


def _build_timeline(
    db: Session,
    *,
    finding: Finding,
    scan: Scan,
    artifact: Artifact,
    investigation: Optional[FindingInvestigation],
) -> list[InvestigationTimelineEventResponse]:
    """Assemble chronological timeline purely from persisted database records."""
    items: list[InvestigationTimelineEventResponse] = [
        InvestigationTimelineEventResponse(
            id=f"detected-{finding.id}",
            event_type="FINDING_DETECTED",
            title="Finding detected",
            details=(
                f"{finding.severity} finding ({finding.rule_id or finding.finding_type}) "
                f"recorded during {scan.scan_type} scan {scan.id[:8]}."
            ),
            actor_name="AISecGuard Scanner Engine",
            actor_email=None,
            timestamp=_utc(finding.created_at) or datetime.now(timezone.utc),
        )
    ]

    if investigation and investigation.id:
        db_events = db.execute(
            select(InvestigationEvent)
            .where(InvestigationEvent.investigation_id == investigation.id)
            .order_by(InvestigationEvent.created_at.asc())
        ).scalars().all()
        for ev in db_events:
            items.append(
                InvestigationTimelineEventResponse(
                    id=ev.id,
                    event_type=ev.event_type,
                    title=ev.title,
                    details=ev.details,
                    actor_name=ev.actor_name,
                    actor_email=ev.actor_email,
                    timestamp=_utc(ev.created_at) or datetime.now(timezone.utc),
                )
            )

    # Include real artifact quarantine/release events occurring at/after finding creation
    finding_ts = _utc(finding.created_at)
    q_events = db.execute(
        select(QuarantineEvent)
        .where(QuarantineEvent.artifact_id == artifact.id)
        .order_by(QuarantineEvent.timestamp.asc())
    ).scalars().all()
    for qe in q_events:
        q_ts = _utc(qe.timestamp)
        if q_ts and finding_ts and q_ts >= finding_ts:
            items.append(
                InvestigationTimelineEventResponse(
                    id=f"quarantine-{qe.id}",
                    event_type=f"ARTIFACT_{qe.action}",
                    title=f"Artifact {qe.action.lower()}",
                    details=qe.reason,
                    actor_name=qe.actor_email or "System",
                    actor_email=qe.actor_email,
                    timestamp=q_ts,
                )
            )

    items.sort(key=lambda e: e.timestamp)
    return items


def _build_workspace_response(
    db: Session,
    *,
    finding: Finding,
    scan: Scan,
    artifact: Artifact,
    investigation: FindingInvestigation,
) -> InvestigationWorkspaceResponse:
    provenance_rec = queries.baseline_provenance(db, artifact.id)
    sig_info = signing_service.verify_artifact(db, artifact)
    lineage_parents = lineage_service.parents_of(db, artifact.id)
    lineage_children = lineage_service.children_of(db, artifact.id)

    expected_matches: Optional[bool] = None
    if provenance_rec and provenance_rec.expected_sha256:
        expected_matches = provenance_rec.expected_sha256.lower() == artifact.sha256.lower()

    sig = sig_info.get("signature")
    provenance_summary = InvestigationProvenanceSummary(
        source_url=provenance_rec.source_url if provenance_rec else None,
        sha256_hash=provenance_rec.sha256_hash if provenance_rec else artifact.sha256,
        expected_sha256=provenance_rec.expected_sha256 if provenance_rec else None,
        expected_hash_matches=expected_matches,
        signature_present=bool(sig_info.get("signed")),
        signature_valid=sig_info.get("valid") if sig_info.get("signed") else None,
        signed_by=sig.signed_by if sig else None,
        signed_at=sig.signed_at if sig else None,
        lineage_parent_count=len(lineage_parents),
        lineage_child_count=len(lineage_children),
    )

    notes: list[InvestigationNote] = []
    if investigation.id:
        notes = list(
            db.execute(
                select(InvestigationNote)
                .where(InvestigationNote.finding_id == finding.id)
                .order_by(InvestigationNote.created_at.asc())
            ).scalars().all()
        )

    timeline = _build_timeline(
        db,
        finding=finding,
        scan=scan,
        artifact=artifact,
        investigation=investigation,
    )

    finding_detail = InvestigationFindingDetail(
        id=finding.id,
        scan_id=finding.scan_id,
        rule_id=finding.rule_id,
        finding_type=finding.finding_type,
        severity=finding.severity,
        title=finding.title,
        description=finding.description,
        evidence=finding.evidence,
        recommendation=finding.recommendation,
        created_at=finding.created_at,
        investigation_status=investigation.status,
    )

    inv_state = InvestigationStateResponse(
        id=investigation.id,
        finding_id=finding.id,
        status=investigation.status,
        remediation_status=investigation.remediation_status,
        remediation_summary=investigation.remediation_summary,
        verification_status=investigation.verification_status,
        verification_scan_id=investigation.verification_scan_id,
        opened_by_email=investigation.opened_by_email,
        updated_by_email=investigation.updated_by_email,
        opened_at=investigation.opened_at,
        remediation_updated_at=investigation.remediation_updated_at,
        verified_at=investigation.verified_at,
        updated_at=investigation.updated_at,
    )

    return InvestigationWorkspaceResponse(
        finding=finding_detail,
        evidence_context=build_evidence_context(finding, artifact, scan),
        scan=InvestigationScanSummary.model_validate(scan),
        artifact=InvestigationArtifactSummary.model_validate(artifact),
        provenance=provenance_summary,
        investigation=inv_state,
        notes=[InvestigationNoteResponse.model_validate(n) for n in notes],
        timeline=timeline,
    )


def get_workspace(
    db: Session,
    finding_id: str,
    current_user: User,
) -> InvestigationWorkspaceResponse:
    finding, scan, artifact = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=True, action="view"
    )
    inv, created = _get_or_create_investigation(
        db, finding, current_user, create_if_missing=True
    )
    if created:
        finding.investigation = inv
    synced = _sync_verification_from_scans(
        db, finding=finding, investigation=inv, origin_scan=scan, artifact=artifact
    )
    if created or synced:
        db.commit()
        if inv.id:
            db.refresh(inv)
    return _build_workspace_response(
        db, finding=finding, scan=scan, artifact=artifact, investigation=inv
    )


def update_status(
    db: Session,
    finding_id: str,
    body: InvestigationStatusUpdate,
    current_user: User,
) -> InvestigationWorkspaceResponse:
    finding, scan, artifact = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=False, action="update investigation status on"
    )
    inv, _ = _get_or_create_investigation(db, finding, current_user, create_if_missing=True)
    finding.investigation = inv

    prev_status = inv.status
    new_status = body.status.value
    now = datetime.now(timezone.utc)

    inv.status = new_status
    inv.updated_by_user_id = current_user.id
    inv.updated_by_email = current_user.email
    inv.updated_at = now

    reason_text = (body.reason or "").strip()
    detail_msg = f"Status updated from {prev_status} to {new_status}" + (
        f" — Reason: {reason_text}" if reason_text else "."
    )
    _record_event(
        db,
        finding_id=finding.id,
        investigation_id=inv.id,
        event_type="STATUS_CHANGED",
        title=f"Status changed to {new_status.replace('_', ' ').title()}",
        details=detail_msg,
        actor=current_user,
        timestamp=now,
    )
    _record_activity(
        db,
        actor=current_user,
        action="INVESTIGATION_STATUS_UPDATED",
        finding_id=finding.id,
        details=f"Finding {finding.id[:8]} ({finding.rule_id or finding.finding_type}): {detail_msg}",
    )
    db.commit()
    db.refresh(inv)
    return _build_workspace_response(
        db, finding=finding, scan=scan, artifact=artifact, investigation=inv
    )


def list_notes(
    db: Session,
    finding_id: str,
    current_user: User,
) -> list[InvestigationNoteResponse]:
    finding, _, _ = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=True, action="view notes for"
    )
    notes = db.execute(
        select(InvestigationNote)
        .where(InvestigationNote.finding_id == finding.id)
        .order_by(InvestigationNote.created_at.asc())
    ).scalars().all()
    return [InvestigationNoteResponse.model_validate(n) for n in notes]


def add_note(
    db: Session,
    finding_id: str,
    body: InvestigationNoteCreate,
    current_user: User,
) -> InvestigationNoteResponse:
    finding, _, _ = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=False, action="add notes to"
    )
    inv, _ = _get_or_create_investigation(db, finding, current_user, create_if_missing=True)
    finding.investigation = inv

    now = datetime.now(timezone.utc)
    trimmed_content = body.content.strip()

    # Guard against accidental duplicate submissions (double click or API retry)
    recent_note = db.execute(
        select(InvestigationNote)
        .where(InvestigationNote.finding_id == finding.id)
        .order_by(desc(InvestigationNote.created_at))
    ).scalars().first()
    if recent_note is not None:
        recent_ts = _utc(recent_note.created_at)
        same_author = (
            recent_note.author_user_id == current_user.id
            or recent_note.author_email == current_user.email
        )
        if (
            same_author
            and recent_note.content.strip() == trimmed_content
            and recent_ts is not None
            and (now - recent_ts) <= _DUPLICATE_NOTE_WINDOW
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate note submission detected. Your note was already recorded.",
            )

    note = InvestigationNote(
        id=str(uuid.uuid4()),
        finding_id=finding.id,
        investigation_id=inv.id,
        author_user_id=current_user.id,
        author_name=_actor_name(current_user),
        author_email=current_user.email,
        content=trimmed_content,
        created_at=now,
    )
    db.add(note)

    inv.updated_by_user_id = current_user.id
    inv.updated_by_email = current_user.email
    inv.updated_at = now

    preview = trimmed_content[:140] + ("…" if len(trimmed_content) > 140 else "")
    _record_event(
        db,
        finding_id=finding.id,
        investigation_id=inv.id,
        event_type="NOTE_ADDED",
        title="Analyst note added",
        details=preview,
        actor=current_user,
        timestamp=now,
    )
    _record_activity(
        db,
        actor=current_user,
        action="INVESTIGATION_NOTE_ADDED",
        finding_id=finding.id,
        details=f"Added investigation note on finding {finding.id[:8]}.",
    )
    db.commit()
    db.refresh(note)
    return InvestigationNoteResponse.model_validate(note)


def update_remediation(
    db: Session,
    finding_id: str,
    body: RemediationUpdate,
    current_user: User,
) -> InvestigationWorkspaceResponse:
    finding, scan, artifact = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=False, action="update remediation for"
    )
    inv, _ = _get_or_create_investigation(db, finding, current_user, create_if_missing=True)
    finding.investigation = inv

    now = datetime.now(timezone.utc)
    new_rem_status = body.remediation_status.value
    inv.remediation_status = new_rem_status
    if body.summary is not None:
        cleaned_summary = body.summary.strip()
        inv.remediation_summary = cleaned_summary or None
    inv.remediation_updated_at = now
    inv.updated_by_user_id = current_user.id
    inv.updated_by_email = current_user.email
    inv.updated_at = now

    # Sync investigation workflow status cleanly ONLY to REMEDIATION_REQUIRED when marked REQUIRED
    # Never mark VERIFIED or RESOLVED simply from clicking remediation completed
    if (
        new_rem_status == RemediationStatus.REQUIRED.value
        and inv.status in (InvestigationStatus.OPEN.value, InvestigationStatus.UNDER_INVESTIGATION.value)
    ):
        inv.status = InvestigationStatus.REMEDIATION_REQUIRED.value

    detail_msg = f"Remediation status set to {new_rem_status}" + (
        f" — Action summary: {inv.remediation_summary}" if inv.remediation_summary else "."
    )
    _record_event(
        db,
        finding_id=finding.id,
        investigation_id=inv.id,
        event_type="REMEDIATION_UPDATED",
        title=f"Remediation marked {new_rem_status.replace('_', ' ').lower()}",
        details=detail_msg,
        actor=current_user,
        timestamp=now,
    )
    _record_activity(
        db,
        actor=current_user,
        action="INVESTIGATION_REMEDIATION_UPDATED",
        finding_id=finding.id,
        details=f"Finding {finding.id[:8]}: {detail_msg}",
    )
    db.commit()
    db.refresh(inv)
    return _build_workspace_response(
        db, finding=finding, scan=scan, artifact=artifact, investigation=inv
    )


def request_verification_rescan(
    db: Session,
    finding_id: str,
    current_user: User,
    *,
    sync: Optional[bool] = None,
    background_tasks: Optional[BackgroundTasks] = None,
) -> VerificationRequestResponse:
    finding, scan, artifact = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=False, action="verify remediation for"
    )
    inv, _ = _get_or_create_investigation(db, finding, current_user, create_if_missing=True)
    finding.investigation = inv

    now = datetime.now(timezone.utc)
    should_sync = sync if sync is not None else getattr(settings, "SYNC_SCANS", True)

    if not should_sync and background_tasks is not None:
        new_scan = Scan(
            id=str(uuid.uuid4()),
            artifact_id=artifact.id,
            scan_type=artifact.artifact_type,
            status=ScanStatus.RUNNING.value,
            risk_level=RiskLevel.UNKNOWN.value,
            risk_score=0,
            started_at=now,
            user_id=current_user.id if current_user else artifact.user_id,
        )
        db.add(new_scan)
        inv.verification_status = VerificationStatus.PENDING_RESCAN.value
        inv.verification_scan_id = new_scan.id
        inv.updated_by_user_id = current_user.id
        inv.updated_by_email = current_user.email
        inv.updated_at = now
        _record_event(
            db,
            finding_id=finding.id,
            investigation_id=inv.id,
            event_type="VERIFICATION_REQUESTED",
            title="Verification re-scan requested",
            details=f"Triggered re-scan {new_scan.id[:8]} on artifact '{artifact.original_filename}'.",
            actor=current_user,
            timestamp=now,
        )
        db.commit()
        scan_service.set_scan_progress(
            new_scan.id, "QUEUED", 15, "Verification re-scan queued for background processing"
        )
        background_tasks.add_task(scan_service.run_scan_in_background, new_scan.id, artifact.id)
        db.refresh(inv)
        workspace = _build_workspace_response(
            db, finding=finding, scan=scan, artifact=artifact, investigation=inv
        )
        return VerificationRequestResponse(
            workspace=workspace,
            verification_scan_id=new_scan.id,
            scan_status=ScanStatus.RUNNING,
            message="Verification re-scan queued.",
        )

    # Synchronous re-scan using actual scan pipeline
    new_scan = scan_service.run_scan(artifact_id=artifact.id, db=db)
    if new_scan.user_id is None and current_user:
        new_scan.user_id = current_user.id
    inv.verification_scan_id = new_scan.id
    inv.verification_status = VerificationStatus.PENDING_RESCAN.value
    inv.updated_by_user_id = current_user.id
    inv.updated_by_email = current_user.email
    inv.updated_at = datetime.now(timezone.utc)
    _record_event(
        db,
        finding_id=finding.id,
        investigation_id=inv.id,
        event_type="VERIFICATION_REQUESTED",
        title="Verification re-scan executed",
        details=f"Executed re-scan {new_scan.id[:8]} on artifact '{artifact.original_filename}'.",
        actor=current_user,
        timestamp=now,
    )
    _sync_verification_from_scans(
        db, finding=finding, investigation=inv, origin_scan=scan, artifact=artifact
    )
    _record_activity(
        db,
        actor=current_user,
        action="INVESTIGATION_VERIFICATION_SCAN",
        finding_id=finding.id,
        details=f"Re-scan {new_scan.id[:8]} finished with verification={inv.verification_status}.",
    )
    db.commit()
    db.refresh(inv)
    db.refresh(artifact)

    workspace = _build_workspace_response(
        db, finding=finding, scan=scan, artifact=artifact, investigation=inv
    )
    result_msg = (
        "Verification scan passed — finding no longer detected."
        if inv.verification_status == VerificationStatus.VERIFIED.value
        else "Verification scan finished — issue is still detected in the artifact."
    )
    return VerificationRequestResponse(
        workspace=workspace,
        verification_scan_id=new_scan.id,
        scan_status=ScanStatus(new_scan.status),
        message=result_msg,
    )


def get_timeline(
    db: Session,
    finding_id: str,
    current_user: User,
) -> list[InvestigationTimelineEventResponse]:
    finding, scan, artifact = _load_finding_bundle(
        db, finding_id, current_user, allow_auditor=True, action="view timeline for"
    )
    return _build_timeline(
        db,
        finding=finding,
        scan=scan,
        artifact=artifact,
        investigation=finding.investigation,
    )
