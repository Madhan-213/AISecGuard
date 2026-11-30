"""
Phase 1: Finding Investigation Workspace Integration & RBAC Tests.
Covers:
  - Opening an investigation from Scan Results & Findings APIs
  - Persisting investigation status independently from severity & scan status
  - Chronological append-only analyst notes + empty & duplicate guards
  - Remediation updates & real re-scan verification (STILL_DETECTED vs VERIFIED)
  - Chronological timeline integrity (only real DB timestamps)
  - Authorization, auditor read-only enforcement, and invalid finding handling
"""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import make_suspicious_pickle_bytes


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


def test_investigation_workspace_full_lifecycle(client: TestClient):
    """End-to-end persistence for status, notes, remediation, verification, and timeline."""
    _, owner_hdr = _reg_login(client, "inv_owner@example.com", "ANALYST")

    # 1. Scan suspicious pickle artifact synchronously
    scan_resp = client.post(
        "/api/v1/scans/model",
        files={"file": ("unsafe_model.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        headers=owner_hdr,
    )
    assert scan_resp.status_code == 201, scan_resp.text
    scan_data = scan_resp.json()
    scan_id = scan_data["id"]

    # 2. Verify Scan Results & Findings endpoints return investigation_status="OPEN"
    scan_detail = client.get(f"/api/v1/scans/{scan_id}", headers=owner_hdr)
    assert scan_detail.status_code == 200
    findings = scan_detail.json()["findings"]
    assert len(findings) >= 1
    finding_id = findings[0]["id"]
    orig_severity = findings[0]["severity"]
    assert findings[0]["investigation_status"] == "OPEN"

    findings_list = client.get("/api/v1/findings/", params={"scan_id": scan_id}, headers=owner_hdr)
    assert findings_list.status_code == 200
    assert any(f["id"] == finding_id and f["investigation_status"] == "OPEN" for f in findings_list.json()["findings"])

    # 3. Open Investigation Workspace and verify metadata + safe technical evidence
    ws_resp = client.get(f"/api/v1/investigations/{finding_id}", headers=owner_hdr)
    assert ws_resp.status_code == 200, ws_resp.text
    ws = ws_resp.json()
    assert ws["finding"]["id"] == finding_id
    assert ws["artifact"]["original_filename"] == "unsafe_model.pkl"
    assert ws["scan"]["id"] == scan_id
    assert ws["investigation"]["status"] == "OPEN"
    assert ws["evidence_context"]["safe_file_reference"].startswith("uploads")
    assert ws["artifact"]["sha256"] in ws["evidence_context"]["hashes"]
    assert [e["event_type"] for e in ws["timeline"]] == ["FINDING_DETECTED", "INVESTIGATION_OPENED"]

    # 4. Update investigation status & verify separation from finding severity and scan status
    for next_status in ("UNDER_INVESTIGATION", "REMEDIATION_REQUIRED", "RESOLVED", "FALSE_POSITIVE", "UNDER_INVESTIGATION"):
        st_resp = client.patch(
            f"/api/v1/investigations/{finding_id}/status",
            json={"status": next_status, "reason": f"Transition to {next_status}"},
            headers=owner_hdr,
        )
        assert st_resp.status_code == 200, st_resp.text
        assert st_resp.json()["investigation"]["status"] == next_status

    refreshed_ws = client.get(f"/api/v1/investigations/{finding_id}", headers=owner_hdr).json()
    assert refreshed_ws["investigation"]["status"] == "UNDER_INVESTIGATION"
    assert refreshed_ws["finding"]["severity"] == orig_severity
    assert refreshed_ws["scan"]["status"] == "COMPLETED"

    single_finding = client.get(f"/api/v1/findings/{finding_id}", headers=owner_hdr).json()
    assert single_finding["investigation_status"] == "UNDER_INVESTIGATION"

    # 5. Add chronological analyst notes + guard against blank & rapid duplicates
    empty_note = client.post(f"/api/v1/investigations/{finding_id}/notes", json={"content": "   "}, headers=owner_hdr)
    assert empty_note.status_code == 422

    n1 = client.post(
        f"/api/v1/investigations/{finding_id}/notes",
        json={"content": "Confirmed pickle GLOBAL opcode invokes subprocess."},
        headers=owner_hdr,
    )
    assert n1.status_code == 201, n1.text
    assert n1.json()["author_email"] == "inv_owner@example.com"

    dup = client.post(
        f"/api/v1/investigations/{finding_id}/notes",
        json={"content": "Confirmed pickle GLOBAL opcode invokes subprocess."},
        headers=owner_hdr,
    )
    assert dup.status_code == 409

    n2 = client.post(
        f"/api/v1/investigations/{finding_id}/notes",
        json={"content": "Escalated to model engineering team for SafeTensors export."},
        headers=owner_hdr,
    )
    assert n2.status_code == 201

    notes_resp = client.get(f"/api/v1/investigations/{finding_id}/notes", headers=owner_hdr)
    assert notes_resp.status_code == 200
    notes = notes_resp.json()
    assert len(notes) == 2
    assert notes[0]["content"].startswith("Confirmed pickle")
    assert notes[1]["content"].startswith("Escalated to model engineering")

    # 6. Remediation updates do NOT fabricate verification status
    rem_req = client.patch(
        f"/api/v1/investigations/{finding_id}/remediation",
        json={"remediation_status": "REQUIRED", "summary": "Re-export as SafeTensors"},
        headers=owner_hdr,
    )
    assert rem_req.status_code == 200
    assert rem_req.json()["investigation"]["remediation_status"] == "REQUIRED"

    rem_done = client.patch(
        f"/api/v1/investigations/{finding_id}/remediation",
        json={"remediation_status": "COMPLETED", "summary": "Requested verification check"},
        headers=owner_hdr,
    )
    assert rem_done.status_code == 200
    assert rem_done.json()["investigation"]["remediation_status"] == "COMPLETED"
    assert rem_done.json()["investigation"]["verification_status"] == "UNVERIFIED"
    assert rem_done.json()["investigation"]["status"] != "RESOLVED"

    # 7. Real verification re-scan on unchanged malicious file confirms STILL_DETECTED
    ver_resp = client.post(f"/api/v1/investigations/{finding_id}/verify?sync=true", headers=owner_hdr)
    assert ver_resp.status_code == 200, ver_resp.text
    ver_data = ver_resp.json()
    assert ver_data["verification_scan_id"] != scan_id
    assert ver_data["workspace"]["investigation"]["verification_status"] == "STILL_DETECTED"

    # 8. Timeline captures real chronological milestones without inventing events
    tl_resp = client.get(f"/api/v1/investigations/{finding_id}/timeline", headers=owner_hdr)
    assert tl_resp.status_code == 200
    event_types = [e["event_type"] for e in tl_resp.json()]
    assert "FINDING_DETECTED" in event_types
    assert "INVESTIGATION_OPENED" in event_types
    assert "STATUS_CHANGED" in event_types
    assert "NOTE_ADDED" in event_types
    assert "REMEDIATION_UPDATED" in event_types
    assert "VERIFICATION_REQUESTED" in event_types
    assert "VERIFICATION_COMPLETED" in event_types


def test_investigation_verification_marks_verified_when_issue_cleared(client: TestClient):
    """If an artifact is remediated and a verification re-scan passes, verification becomes VERIFIED."""
    _, owner_hdr = _reg_login(client, "rem_owner@example.com", "ANALYST")

    # Upload unpinned requirements.txt -> produces DEP-003
    req_resp = client.post(
        "/api/v1/scans/dependency",
        files={"file": ("requirements.txt", io.BytesIO(b"numpy\n"), "text/plain")},
        headers=owner_hdr,
    )
    assert req_resp.status_code == 201, req_resp.text
    scan_data = req_resp.json()
    finding = next(f for f in scan_data["findings"] if f["rule_id"] == "DEP-003")

    # Fetch artifact to inspect stored filename and simulate remediated file on disk
    art = client.get(f"/api/v1/artifacts/{scan_data['artifact_id']}", headers=owner_hdr).json()
    from app.core.config import settings
    stored_path = Path(settings.UPLOAD_DIR) / art["filename"]
    assert stored_path.exists()
    stored_path.write_text("numpy==2.1.3\n", encoding="utf-8")

    # Run verification re-scan
    ver = client.post(f"/api/v1/investigations/{finding['id']}/verify?sync=true", headers=owner_hdr)
    assert ver.status_code == 200, ver.text
    assert ver.json()["workspace"]["investigation"]["verification_status"] == "VERIFIED"


def test_investigation_authorization_and_invalid_id(client: TestClient):
    """Cross-tenant analysts get 403; Auditors are read-only; invalid IDs return 404."""
    _, owner_hdr = _reg_login(client, "inv_a@example.com", "ANALYST")
    _, other_hdr = _reg_login(client, "inv_b@example.com", "ANALYST")
    _, aud_hdr = _reg_login(client, "inv_aud@example.com", "AUDITOR")

    scan_resp = client.post(
        "/api/v1/scans/model",
        files={"file": ("auth_test.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        headers=owner_hdr,
    )
    finding_id = scan_resp.json()["findings"][0]["id"]

    # Invalid ID -> 404
    assert client.get("/api/v1/investigations/non-existent-uuid", headers=owner_hdr).status_code == 404

    # Another analyst -> 403 on all investigation endpoints
    assert client.get(f"/api/v1/investigations/{finding_id}", headers=other_hdr).status_code == 403
    assert client.patch(f"/api/v1/investigations/{finding_id}/status", json={"status": "RESOLVED"}, headers=other_hdr).status_code == 403
    assert client.post(f"/api/v1/investigations/{finding_id}/notes", json={"content": "hijack"}, headers=other_hdr).status_code == 403

    # Auditor -> 200 read-only, 403 on mutations
    assert client.get(f"/api/v1/investigations/{finding_id}", headers=aud_hdr).status_code == 200
    assert client.get(f"/api/v1/investigations/{finding_id}/timeline", headers=aud_hdr).status_code == 200
    assert client.patch(f"/api/v1/investigations/{finding_id}/status", json={"status": "RESOLVED"}, headers=aud_hdr).status_code == 403
    assert client.post(f"/api/v1/investigations/{finding_id}/notes", json={"content": "audit note"}, headers=aud_hdr).status_code == 403
    assert client.patch(f"/api/v1/investigations/{finding_id}/remediation", json={"remediation_status": "REQUIRED"}, headers=aud_hdr).status_code == 403
    assert client.post(f"/api/v1/investigations/{finding_id}/verify?sync=true", headers=aud_hdr).status_code == 403
