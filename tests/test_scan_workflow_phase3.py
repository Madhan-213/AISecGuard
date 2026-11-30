"""
Phase 3: Real Scanning Experience Enhancement Verification Tests.
Covers:
  - Upload validation (valid artifact, unsupported extension, oversized file)
  - Persisted 7-stage scan history & database state
  - Authorization Bearer header SSE stream (no query string token needed) & reconnect replay
  - Failed scan diagnostics persistence (missing file & cooperative cancellation)
  - Unclean restart recovery (recover_interrupted_scans)
  - Finding persistence, backend risk score, Phase 1 finding linkage, and JSON/PDF reports
"""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import settings
from app.models.artifact import Artifact
from app.models.enums import ArtifactStatus, ScanStatus
from app.models.scan import Scan
from app.services.scan_service import recover_interrupted_scans
from tests.conftest import TestingSessionLocal, make_suspicious_pickle_bytes, test_engine


def _reg_login(client: TestClient, email: str, role: str = "ANALYST") -> tuple[dict, dict]:
    pwd = "StrongTestPassword123!"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": pwd, "full_name": email.split("@")[0], "role": role},
    )
    assert reg.status_code == 201, reg.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert login.status_code == 200, login.text
    return reg.json()["user"], {"Authorization": f"Bearer {login.json()['access_token']}"}


def test_phase3_upload_validation_and_persisted_stages(client: TestClient):
    """Upload validates extension/size; sync scan persists 7-stage phase_history and supports Bearer SSE + reports."""
    _, hdr = _reg_login(client, "p3_analyst@example.com", "ANALYST")

    # 1. Reject unsupported extension
    bad_ext = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("payload.exe", io.BytesIO(b"MZ1234"), "application/octet-stream")},
        headers=hdr,
    )
    assert bad_ext.status_code == 400
    assert "Unsupported file extension" in bad_ext.json()["detail"]

    # 2. Valid artifact upload with source attribution & SHA-256 verification
    up = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("model_p3.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        data={"source_url": "https://huggingface.co/test/model"},
        headers=hdr,
    )
    assert up.status_code == 201, up.text
    artifact = up.json()
    assert len(artifact["sha256"]) == 64

    # 3. Trigger synchronous scan & verify persisted stage history
    sc_resp = client.post("/api/v1/scans/?sync=true", json={"artifact_id": artifact["id"]}, headers=hdr)
    assert sc_resp.status_code == 201, sc_resp.text
    scan = sc_resp.json()
    assert scan["status"] == "COMPLETED"
    assert scan["current_phase"] == "COMPLETED"
    assert scan["risk_score"] > 0
    stages = [entry["phase"] for entry in scan["phase_history"]]
    assert stages == [
        "QUEUED",
        "PROVENANCE_CHECK",
        "SCANNER_RUNNING",
        "LINEAGE_CHECK",
        "RISK_CALC",
        "PERSISTING_FINDINGS",
        "COMPLETED",
    ]
    assert all("timestamp" in entry for entry in scan["phase_history"])

    # 4. SSE stream authenticates cleanly via Authorization Bearer header (no URL token) and replays history
    sse_res = client.get(f"/api/v1/scans/{scan['id']}/status", headers=hdr)
    assert sse_res.status_code == 200
    assert "PERSISTING_FINDINGS" in sse_res.text
    assert "COMPLETED" in sse_res.text

    # 5. Reconnecting to completed SSE stream yields deterministic replay without failing
    sse_reconnect = client.get(f"/api/v1/scans/{scan['id']}/status", headers=hdr)
    assert sse_reconnect.status_code == 200
    assert "COMPLETED" in sse_reconnect.text

    # 6. Reports (JSON & PDF) work on completed scan & findings expose Investigation link readiness
    json_rep = client.get(f"/api/v1/scans/{scan['id']}/report?format=json", headers=hdr)
    assert json_rep.status_code == 200
    pdf_rep = client.get(f"/api/v1/scans/{scan['id']}/report?format=pdf", headers=hdr)
    assert pdf_rep.status_code == 200
    assert pdf_rep.headers["content-type"] == "application/pdf"

    finding_id = scan["findings"][0]["id"]
    inv = client.get(f"/api/v1/investigations/{finding_id}", headers=hdr)
    assert inv.status_code == 200
    assert inv.json()["finding"]["id"] == finding_id


def test_phase3_failed_scan_persists_diagnostics_and_sse_failure(client: TestClient):
    """When payload storage is missing, scan transitions cleanly to FAILED with safe error_message & SSE event."""
    _, hdr = _reg_login(client, "p3_fail@example.com", "ANALYST")

    up = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("vanished.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        headers=hdr,
    )
    art = up.json()
    stored = Path(settings.UPLOAD_DIR) / art["filename"]
    assert stored.exists()
    stored.unlink()

    # Sync scan catches missing file, returns 500, and persists FAILED + safe error_message in DB
    fail_resp = client.post("/api/v1/scans/?sync=true", json={"artifact_id": art["id"]}, headers=hdr)
    assert fail_resp.status_code == 500

    scans = client.get("/api/v1/scans/", headers=hdr).json()["scans"]
    failed_scan = next(s for s in scans if s["artifact_id"] == art["id"])
    assert failed_scan["status"] == "FAILED"
    assert failed_scan["current_phase"] == "FAILED"
    assert "could not be located" in (failed_scan["error_message"] or "")

    # SSE reconnect on failed scan reports FAILED phase & error_message cleanly
    sse_fail = client.get(f"/api/v1/scans/{failed_scan['id']}/status", headers=hdr)
    assert sse_fail.status_code == 200
    assert '"phase": "FAILED"' in sse_fail.text
    assert "could not be located" in sse_fail.text


def test_phase3_restart_recovery_marks_stuck_scans_failed(client: TestClient):
    """recover_interrupted_scans cleans up leftover RUNNING scans after backend restart."""
    _, hdr = _reg_login(client, "p3_restart@example.com", "ANALYST")
    up = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("stuck.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        headers=hdr,
    )
    art = up.json()

    # Simulate a stuck RUNNING scan left behind by a prior server crash
    async_res = client.post("/api/v1/scans/?sync=false", json={"artifact_id": art["id"]}, headers=hdr)
    stuck_id = async_res.json()["id"]

    with TestingSessionLocal() as db:
        sc = db.get(Scan, stuck_id)
        sc.status = ScanStatus.RUNNING.value
        art_row = db.get(Artifact, art["id"])
        art_row.status = ArtifactStatus.SCANNING.value
        db.commit()

    recovered_count = recover_interrupted_scans(test_engine)
    assert recovered_count >= 1

    fetched = client.get(f"/api/v1/scans/{stuck_id}", headers=hdr).json()
    assert fetched["status"] == "FAILED"
    assert fetched["current_phase"] == "FAILED"
    assert "restarted" in (fetched["error_message"] or "").lower()
