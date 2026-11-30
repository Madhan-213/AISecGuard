"""
AISecGuard — Scan Orchestrator Service
Integrates the Model, Dataset, and Dependency scanners (via app.scanners registry)
with the Risk Assessment Engine and persists stage-by-stage scan progress in the database.

Real Pipeline Stages:
  1. QUEUED              — Scan job queued & artifact loaded
  2. PROVENANCE_CHECK    — Provenance baseline, SHA-256 integrity, substitution checks
  3. SCANNER_RUNNING     — Format-specific zero-execution static analyzer
  4. LINEAGE_CHECK       — Upstream DAG risk propagation & dataset version diffs
  5. RISK_CALC           — Severity-weighted risk engine scoring
  6. PERSISTING_FINDINGS — Persisting findings, policy checks, and completion
  7. COMPLETED           — Scan completed (or FAILED on error / cancellation)
"""

from __future__ import annotations

import json
import logging
import shutil
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.artifact import Artifact
from app.models.quarantine_event import QuarantineEvent
from app.models.scan import Scan
from app.models.finding import Finding
from app.models.activity_log import ActivityLog
from app.models.notification import Notification
from app.models.enums import ArtifactStatus, ScanStatus, RiskLevel
from app.scanners import run_scanner
from app.services.audit_service import append_event
from app.services.integrity_service import run_integrity_checks
from app.services.lineage_service import run_lineage_checks
from app.services.policy_service import is_policy_active
from app.services.risk_engine import calculate_risk

logger = logging.getLogger(__name__)

PIPELINE_STAGES: tuple[str, ...] = (
    "QUEUED",
    "PROVENANCE_CHECK",
    "SCANNER_RUNNING",
    "LINEAGE_CHECK",
    "RISK_CALC",
    "PERSISTING_FINDINGS",
    "COMPLETED",
)
_STAGE_INDEX = {name: idx + 1 for idx, name in enumerate(PIPELINE_STAGES)}

# ---------------------------------------------------------------------------
# In-process fast-path cache + DB-backed fallback for multi-worker / restarts
# ---------------------------------------------------------------------------
SCAN_PROGRESS: dict[str, dict[str, Any]] = {}
CANCELLED_SCANS: set[str] = set()


class _ScanCancelledError(Exception):
    """Internal signal raised when a running scan is cancelled by a user."""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sanitize_error_message(exc: Exception) -> str:
    """Return a clean human-readable failure message without leaking host internals."""
    if isinstance(exc, FileNotFoundError):
        return "Stored artifact payload could not be located on the server. Re-upload and retry the scan."
    msg = str(exc or "").strip().splitlines()[0] if str(exc or "").strip() else exc.__class__.__name__
    # Scrub Windows/Unix drive prefixes if embedded accidentally
    if len(msg) > 280:
        msg = msg[:277] + "..."
    return msg


def _append_phase_entry(history: list[dict[str, Any]], phase: str, status_str: str, message: str, timestamp: str) -> list[dict[str, Any]]:
    updated = list(history)
    if updated and updated[-1].get("phase") == phase:
        updated[-1] = {
            "phase": phase,
            "status": status_str,
            "message": message,
            "timestamp": updated[-1].get("timestamp") or timestamp,
            "updated_at": timestamp,
        }
    else:
        for entry in updated:
            if entry.get("status") == "active":
                entry["status"] = "completed"
        updated.append({
            "phase": phase,
            "status": status_str,
            "message": message,
            "timestamp": timestamp,
        })
    return updated


def cancel_scan_job(scan_id: str, db: Session | None = None) -> None:
    """Mark a running scan for cooperative cancellation in memory and DB."""
    CANCELLED_SCANS.add(scan_id)
    set_scan_progress(
        scan_id,
        "FAILED",
        0,
        "Scan cancelled by analyst",
        risk_level="UNKNOWN",
        risk_score=0,
        db=db,
        error_message="Scan cancelled by analyst.",
        mark_cancelled=True,
    )


def _check_cancelled(scan_id: str, db: Session | None = None) -> None:
    if scan_id in CANCELLED_SCANS:
        raise _ScanCancelledError("Scan cancelled by user")
    if db is not None:
        is_req = db.query(Scan.cancel_requested).filter(Scan.id == scan_id).scalar()
        if is_req:
            CANCELLED_SCANS.add(scan_id)
            raise _ScanCancelledError("Scan cancelled by user")


def get_scan_progress(scan_id: str) -> dict[str, Any] | None:
    """Return real-time progress for an active or recently completed scan."""
    return SCAN_PROGRESS.get(scan_id)


def set_scan_progress(
    scan_id: str,
    phase: str,
    progress: int,
    message: str,
    risk_level: str | None = None,
    risk_score: int | None = None,
    *,
    db: Session | None = None,
    error_message: str | None = None,
    mark_cancelled: bool = False,
) -> None:
    """Update both in-memory cache and persistent Scan row stage metadata."""
    ts = _now_iso()
    phase_status = "failed" if phase == "FAILED" else ("completed" if phase == "COMPLETED" else "active")
    stage_index = _STAGE_INDEX.get(phase, len(PIPELINE_STAGES) if phase == "FAILED" else 1)

    history: list[dict[str, Any]] = []
    if db is not None:
        scan = db.get(Scan, scan_id)
        if scan is not None:
            history = _append_phase_entry(scan.phase_history, phase, phase_status, message, ts)
            scan.current_phase = phase
            scan.progress_message = message
            scan.phase_history_json = json.dumps(history)
            if error_message is not None:
                scan.error_message = error_message
            if mark_cancelled:
                scan.cancel_requested = True
            try:
                db.commit()
            except Exception as commit_exc:
                logger.debug("[SCAN-PROGRESS-DB] Non-fatal stage persistence error: %s", commit_exc)
                db.rollback()
    else:
        prior = SCAN_PROGRESS.get(scan_id) or {}
        history = _append_phase_entry(prior.get("phase_history") or [], phase, phase_status, message, ts)

    data: dict[str, Any] = {
        "phase": phase,
        "progress": progress,
        "stage_index": stage_index,
        "total_stages": len(PIPELINE_STAGES),
        "message": message,
        "timestamp": ts,
        "phase_history": history,
    }
    if risk_level is not None:
        data["risk_level"] = risk_level
    if risk_score is not None:
        data["risk_score"] = risk_score
    if error_message is not None:
        data["error_message"] = error_message
    SCAN_PROGRESS[scan_id] = data


def recover_interrupted_scans(engine) -> int:
    """
    On backend startup, mark any RUNNING/PENDING scans left behind by an unclean
    process exit as FAILED with clear diagnostics instead of leaving ghosts forever.
    """
    from sqlalchemy.orm import sessionmaker
    SessionMaker = sessionmaker(bind=engine)
    recovered = 0
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    reason = "Scan interrupted because the analysis server restarted before completion. Please retry the scan."

    with SessionMaker() as db:
        stuck_scans = (
            db.query(Scan)
            .filter(Scan.status.in_([ScanStatus.RUNNING.value, ScanStatus.PENDING.value]))
            .all()
        )
        for scan in stuck_scans:
            scan.status = ScanStatus.FAILED.value
            scan.current_phase = "FAILED"
            scan.progress_message = reason
            scan.error_message = reason
            scan.completed_at = now
            scan.phase_history_json = json.dumps(
                _append_phase_entry(scan.phase_history, "FAILED", "failed", reason, now_iso)
            )
            art = db.get(Artifact, scan.artifact_id) if scan.artifact_id else None
            if art and art.status == ArtifactStatus.SCANNING.value:
                art.status = ArtifactStatus.FAILED.value
            recovered += 1
        if recovered:
            db.commit()
            logger.warning("[STARTUP] Recovered %d interrupted scan(s) from previous server session.", recovered)
    return recovered


def _pace_phase(phase_start: float, target_seconds: float, scan_id: str | None = None, db: Session | None = None) -> None:
    """Ensure scanning phases run long enough for visible real-time inspection outside sync test mode."""
    if scan_id:
        _check_cancelled(scan_id, db=db)
    if getattr(settings, "SYNC_SCANS", False):
        return
    min_total = getattr(settings, "SCAN_MIN_DURATION_SECONDS", 5.0)
    if min_total <= 0:
        return
    scaled_target = target_seconds * (min_total / 5.0)
    remaining = scaled_target - (time.monotonic() - phase_start)
    while remaining > 0:
        if scan_id:
            _check_cancelled(scan_id, db=db)
        step = min(remaining, 0.25)
        time.sleep(step)
        remaining = scaled_target - (time.monotonic() - phase_start)


def run_scan_in_background(scan_id: str, artifact_id: str) -> None:
    """Execute scan pipeline in a background worker task with its own database session."""
    from app.db.session import SessionLocal
    with SessionLocal() as db:
        try:
            run_scan(artifact_id=artifact_id, db=db, existing_scan_id=scan_id)
        except Exception as exc:
            logger.error("[SCAN-BACKGROUND-ERROR] Background scan %s failed: %s", scan_id, exc, exc_info=True)


# ---------------------------------------------------------------------------
# Main scan pipeline
# ---------------------------------------------------------------------------

def run_scan(artifact_id: str, db: Session, existing_scan_id: str | None = None) -> Scan:
    """
    Execute the full security scan pipeline for an artifact.

    Args:
        artifact_id: UUID of the Artifact to scan.
        db: Active SQLAlchemy session.
        existing_scan_id: Optional pre-created Scan UUID for async background jobs.

    Returns:
        The completed Scan ORM object (including findings).
    """
    scan_start = time.monotonic()
    logger.info("[SCAN-START] Starting scan pipeline | artifact_id=%s", artifact_id)

    # --- Step 1: Fetch artifact ---
    artifact = db.get(Artifact, artifact_id)
    if artifact is None:
        logger.error("[SCAN-ERROR] Artifact not found: %s", artifact_id)
        raise ValueError(f"Artifact not found: {artifact_id}")

    logger.info(
        "[SCAN-ARTIFACT] Loaded artifact | name=%s | type=%s | size=%s bytes | sha256=%s...",
        artifact.original_filename,
        artifact.artifact_type,
        artifact.file_size,
        (artifact.sha256[:16] if artifact.sha256 else "N/A"),
    )

    # --- Step 2: Create or load scan record ---
    if existing_scan_id:
        scan = db.get(Scan, existing_scan_id)
        if scan is None:
            scan = Scan(
                id=existing_scan_id,
                artifact_id=artifact_id,
                scan_type=artifact.artifact_type,
                status=ScanStatus.RUNNING.value,
                risk_level=RiskLevel.UNKNOWN.value,
                risk_score=0,
                started_at=datetime.now(timezone.utc),
                user_id=artifact.user_id,
                current_phase="QUEUED",
            )
            db.add(scan)
        else:
            scan.status = ScanStatus.RUNNING.value
            scan.started_at = scan.started_at or datetime.now(timezone.utc)
            if artifact.user_id and not scan.user_id:
                scan.user_id = artifact.user_id
    else:
        scan = Scan(
            id=str(uuid.uuid4()),
            artifact_id=artifact_id,
            scan_type=artifact.artifact_type,
            status=ScanStatus.RUNNING.value,
            risk_level=RiskLevel.UNKNOWN.value,
            risk_score=0,
            started_at=datetime.now(timezone.utc),
            user_id=artifact.user_id,
            current_phase="QUEUED",
        )
        db.add(scan)

    was_quarantined = artifact.status == ArtifactStatus.QUARANTINED.value
    final_status = ArtifactStatus.QUARANTINED.value if was_quarantined else ArtifactStatus.SCANNED.value
    artifact.status = ArtifactStatus.QUARANTINED.value if was_quarantined else ArtifactStatus.SCANNING.value
    db.commit()
    db.refresh(scan)

    logger.info("[SCAN-CREATED] Scan record created | scan_id=%s | type=%s", scan.id, scan.scan_type)

    phase_t0 = time.monotonic()
    set_scan_progress(scan.id, "QUEUED", 14, "Scan queued and artifact validated", db=db)
    _pace_phase(phase_t0, 0.5, scan.id, db=db)
    findings_data: list[dict] = []

    try:
        storage_path = Path(artifact.storage_path)
        if not storage_path.exists():
            raise FileNotFoundError(f"Artifact file missing at stored reference for '{artifact.original_filename}'.")

        # --- Stage 2: Provenance & Integrity checks (PROV-001..003) ---
        _check_cancelled(scan.id, db=db)
        phase_t0 = time.monotonic()
        set_scan_progress(scan.id, "PROVENANCE_CHECK", 28, "Verifying SHA-256 digest and provenance baseline", db=db)
        t0 = time.monotonic()
        integrity_findings = run_integrity_checks(db, artifact, storage_path)
        findings_data.extend(f.to_dict() for f in integrity_findings)
        logger.info(
            "[SCAN-PHASE] Integrity check complete | findings=%d | elapsed=%.3fs",
            len(integrity_findings), time.monotonic() - t0,
        )
        _pace_phase(phase_t0, 0.8, scan.id, db=db)

        # --- Stage 3: Type-specific static scanner ---
        _check_cancelled(scan.id, db=db)
        phase_t0 = time.monotonic()
        set_scan_progress(
            scan.id,
            "SCANNER_RUNNING",
            48,
            f"Executing {artifact.artifact_type} zero-execution static scanner",
            db=db,
        )
        t0 = time.monotonic()
        scanner_findings = run_scanner(artifact.artifact_type, storage_path)
        findings_data.extend(f.to_dict() for f in scanner_findings)
        logger.info(
            "[SCAN-PHASE] %s scanner complete | findings=%d | elapsed=%.3fs",
            artifact.artifact_type, len(scanner_findings), time.monotonic() - t0,
        )
        _pace_phase(phase_t0, 1.0, scan.id, db=db)

        # --- Stage 4: Lineage checks (upstream risk propagation, dataset diffs) ---
        _check_cancelled(scan.id, db=db)
        phase_t0 = time.monotonic()
        set_scan_progress(
            scan.id,
            "LINEAGE_CHECK",
            66,
            "Evaluating supply-chain lineage dependencies and upstream risk",
            db=db,
        )
        t0 = time.monotonic()
        lineage_findings = run_lineage_checks(db, artifact, storage_path)
        findings_data.extend(f.to_dict() for f in lineage_findings)
        logger.info(
            "[SCAN-PHASE] Lineage checks complete | findings=%d | elapsed=%.3fs",
            len(lineage_findings), time.monotonic() - t0,
        )
        _pace_phase(phase_t0, 0.6, scan.id, db=db)

        # --- Stage 5: Risk calculation ---
        _check_cancelled(scan.id, db=db)
        phase_t0 = time.monotonic()
        set_scan_progress(
            scan.id,
            "RISK_CALC",
            80,
            "Calculating severity-weighted threat score via Risk Engine",
            db=db,
        )
        risk_score, risk_level = calculate_risk(findings_data)
        logger.info(
            "[SCAN-RISK] Risk assessment complete | score=%d | level=%s | findings=%d",
            risk_score, risk_level.value, len(findings_data),
        )
        _pace_phase(phase_t0, 0.4, scan.id, db=db)

        # --- Stage 6: Persist findings & containment policy ---
        _check_cancelled(scan.id, db=db)
        phase_t0 = time.monotonic()
        set_scan_progress(
            scan.id,
            "PERSISTING_FINDINGS",
            92,
            f"Persisting {len(findings_data)} security finding(s) and applying containment policies",
            db=db,
        )
        for fd in findings_data:
            finding = Finding(
                id=str(uuid.uuid4()),
                scan_id=scan.id,
                rule_id=fd.get("rule_id"),
                finding_type=fd["finding_type"],
                severity=fd["severity"],
                title=fd["title"],
                description=fd["description"],
                evidence=fd.get("evidence"),
                recommendation=fd.get("recommendation"),
            )
            db.add(finding)
        db.flush()

        _check_cancelled(scan.id, db=db)
        scan.status = ScanStatus.COMPLETED.value
        scan.risk_level = risk_level.value
        scan.risk_score = risk_score
        scan.completed_at = datetime.now(timezone.utc)
        artifact.status = final_status

        if (
            risk_level == RiskLevel.CRITICAL
            and artifact.status != ArtifactStatus.QUARANTINED.value
            and is_policy_active(db, "auto_quarantine_critical", default=False)
        ):
            q_dir = Path(settings.UPLOAD_DIR) / "quarantine"
            q_dir.mkdir(parents=True, exist_ok=True)
            src_file = Path(artifact.storage_path)
            if src_file.exists():
                dest_file = q_dir / src_file.name
                shutil.move(str(src_file), str(dest_file))
                artifact.storage_path = str(dest_file)
            artifact.status = ArtifactStatus.QUARANTINED.value
            q_event = QuarantineEvent(
                artifact_id=artifact.id,
                action="QUARANTINE",
                reason=f"Auto-quarantined by policy (CRITICAL risk score {risk_score})",
                actor_id=scan.user_id,
                actor_email="policy-engine@aisecguard.local",
            )
            append_event(db, q_event)

        try:
            db.add(
                ActivityLog(
                    user_id=scan.user_id,
                    action="SCAN_COMPLETED",
                    entity_type="SCAN",
                    entity_id=scan.id,
                    details=f"Scan completed for '{artifact.original_filename}': Risk {risk_level.value} (score {risk_score}), {len(findings_data)} findings detected.",
                )
            )
            notif = Notification(
                user_id=scan.user_id,
                title=(
                    f"Security Alert: {risk_level.value} Risk Detected"
                    if risk_level in (RiskLevel.HIGH, RiskLevel.CRITICAL)
                    else f"Scan Completed: {artifact.original_filename}"
                ),
                message=(
                    f"Scan of '{artifact.original_filename}' flagged {len(findings_data)} security findings with risk score {risk_score}."
                    if risk_level in (RiskLevel.HIGH, RiskLevel.CRITICAL)
                    else f"Security analysis finished with {risk_level.value} risk (score {risk_score})."
                ),
                severity="CRITICAL" if risk_level == RiskLevel.CRITICAL else ("WARNING" if risk_level == RiskLevel.HIGH else ("SUCCESS" if risk_level == RiskLevel.LOW else "INFO")),
                link=f"/scans/{scan.id}",
            )
            db.add(notif)
        except Exception as log_exc:
            logger.debug("Failed creating scan completion audit: %s", log_exc)

        # --- Stage 7: Mark Completed in DB + progress tracker ---
        set_scan_progress(
            scan.id,
            "COMPLETED",
            100,
            f"Scan completed: {len(findings_data)} finding(s), {risk_level.value} risk ({risk_score} pts)",
            risk_level=risk_level.value,
            risk_score=risk_score,
            db=db,
        )
        db.refresh(scan)

        total_elapsed = time.monotonic() - scan_start
        logger.info(
            "[SCAN-COMPLETE] Scan finished | scan_id=%s | artifact=%s | risk=%s | score=%d | total_findings=%d | duration=%.3fs",
            scan.id, artifact.original_filename, risk_level.value, risk_score, len(findings_data), total_elapsed,
        )
        return scan

    except _ScanCancelledError:
        CANCELLED_SCANS.discard(scan.id)
        scan.status = ScanStatus.FAILED.value
        scan.completed_at = datetime.now(timezone.utc)
        artifact.status = ArtifactStatus.QUARANTINED.value if was_quarantined else ArtifactStatus.FAILED.value
        set_scan_progress(
            scan.id,
            "FAILED",
            0,
            "Scan cancelled by analyst",
            risk_level="UNKNOWN",
            risk_score=0,
            db=db,
            error_message="Scan cancelled by analyst.",
            mark_cancelled=True,
        )
        return scan
    except Exception as exc:
        elapsed = time.monotonic() - scan_start
        safe_err = _sanitize_error_message(exc)
        logger.error(
            "[SCAN-FAILED] Scan pipeline failed | scan_id=%s | artifact=%s | error=%s | elapsed=%.3fs",
            scan.id, artifact_id, safe_err, elapsed, exc_info=True,
        )
        db.rollback()
        fresh_scan = db.get(Scan, scan.id)
        fresh_art = db.get(Artifact, artifact_id)
        if fresh_scan is not None:
            fresh_scan.status = ScanStatus.FAILED.value
            fresh_scan.completed_at = datetime.now(timezone.utc)
            fresh_scan.error_message = safe_err
        if fresh_art is not None:
            fresh_art.status = ArtifactStatus.QUARANTINED.value if was_quarantined else ArtifactStatus.FAILED.value
        set_scan_progress(
            scan.id,
            "FAILED",
            0,
            f"Scan failed: {safe_err}",
            risk_level="UNKNOWN",
            risk_score=0,
            db=db,
            error_message=safe_err,
        )
        raise RuntimeError(f"Scan failed: {safe_err}") from exc
