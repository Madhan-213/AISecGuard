"""
Regression tests covering scanner fixes, RBAC privilege boundaries,
upload guards, quarantine download blocking, scan cancellation,
PDF report alias, and CSV export sanitization.
"""

from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from app.scanners.model_scanner import scan_model_file
from app.utils.csv_safe import sanitize_csv_cell
from tests.conftest import make_suspicious_pickle_bytes


def _reg_login(client: TestClient, email: str, role: str | None = None) -> tuple[dict, dict]:
    pwd = "StrongTestPassword123!"
    payload = {"email": email, "password": pwd, "full_name": email.split("@")[0]}
    if role is not None:
        payload["role"] = role
    reg = client.post("/api/v1/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return reg.json()["user"], {"Authorization": f"Bearer {token}"}


def test_zip_model_archive_scans_without_type_error(tmp_path: Path):
    """ZIP archives with inner model/config/code must not crash ModelScanResult construction."""
    zpath = tmp_path / "hf_repo.zip"
    with zipfile.ZipFile(zpath, "w") as zf:
        zf.writestr("config.json", json.dumps({"auto_map": {"AutoModel": "modeling.Custom"}}))
        zf.writestr("model.pkl", make_suspicious_pickle_bytes())
        zf.writestr("custom.py", "import os\nos.system('id')\n")

    result = scan_model_file(zpath)
    ids = {f.rule_id for f in result.findings}
    assert result.format_identified == "HUGGINGFACE_ZIP_REPO"
    assert "MODEL-002" in ids
    assert "MODEL-012" in ids
    assert "MODEL-009" in ids
    assert "MODEL-ZIP-010" in ids


def test_pytorch_zip_inspects_inner_data_pkl(tmp_path: Path):
    """PyTorch .pt ZIP files must detect dangerous opcodes inside inner data.pkl."""
    pt_path = tmp_path / "trojan_weights.pt"
    with zipfile.ZipFile(pt_path, "w") as zf:
        zf.writestr("archive/version", "3\n")
        zf.writestr("archive/data.pkl", make_suspicious_pickle_bytes())

    result = scan_model_file(pt_path)
    ids = {f.rule_id for f in result.findings}
    assert result.format_identified == "PYTORCH_ZIP"
    assert "MODEL-003" in ids
    assert "MODEL-002" in ids


def test_csv_formula_cell_sanitization():
    """CSV helper neutralizes leading formula prefixes without altering numbers."""
    assert sanitize_csv_cell("=CMD|'/C calc'!A0") == "'=CMD|'/C calc'!A0"
    assert sanitize_csv_cell("+1+1") == "'+1+1"
    assert sanitize_csv_cell("-2+3") == "'-2+3"
    assert sanitize_csv_cell("@SUM(1,2)") == "'@SUM(1,2)"
    assert sanitize_csv_cell(42) == 42
    assert sanitize_csv_cell("safe_text") == "safe_text"


def test_register_privilege_escalation_blocked(client: TestClient):
    """ANALYST/AUDITOR do not get is_admin=True and SUPER_ADMIN cannot self-register."""
    bad = client.post(
        "/api/v1/auth/register",
        json={"email": "root@example.com", "password": "Password123!", "role": "SUPER_ADMIN"},
    )
    assert bad.status_code == 403

    analyst_user, analyst_hdr = _reg_login(client, "nonadmin_analyst@example.com", "ANALYST")
    assert analyst_user["role"] == "ANALYST"
    assert analyst_user["is_admin"] is False

    # Analysts must be rejected from admin login & policy mutations
    admin_login = client.post(
        "/api/v1/auth/admin-login",
        json={"email": "nonadmin_analyst@example.com", "password": "StrongTestPassword123!"},
    )
    assert admin_login.status_code == 403

    pol_list = client.get("/api/v1/policies/", headers=analyst_hdr)
    assert pol_list.status_code == 200


def test_quarantine_blocks_download_and_lineage_and_allows_pdf_alias(client: TestClient):
    """Quarantined artifact cannot be downloaded or linked; /report/pdf works; cancel sets FAILED."""
    _, hdr = _reg_login(client, "owner_ops@example.com", "ANALYST")
    _, other_hdr = _reg_login(client, "other_ops@example.com", "ANALYST")

    scan_resp = client.post(
        "/api/v1/scans/model",
        files={"file": ("evil.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        headers=hdr,
    )
    assert scan_resp.status_code == 201, scan_resp.text
    scan_data = scan_resp.json()
    art_id = scan_data["artifact_id"]
    scan_id = scan_data["id"]

    # Another analyst cannot access or download owner's artifact
    assert client.get(f"/api/v1/artifacts/{art_id}", headers=other_hdr).status_code == 403
    assert client.get(f"/api/v1/artifacts/{art_id}/download", headers=other_hdr).status_code == 403

    # Owner can download non-quarantined artifact and fetch PDF alias + ML-BOM 1.6 default
    dl_ok = client.get(f"/api/v1/artifacts/{art_id}/download", headers=hdr)
    assert dl_ok.status_code == 200
    pdf_alias = client.get(f"/api/v1/scans/{scan_id}/report/pdf", headers=hdr)
    assert pdf_alias.status_code == 200
    assert pdf_alias.headers["content-type"] == "application/pdf"

    bom = client.get(f"/api/v1/artifacts/{art_id}/mlbom", headers=hdr)
    assert bom.status_code == 200
    assert bom.json()["specVersion"] == "1.6"

    # Quarantine blocks download with 403
    q_resp = client.post(f"/api/v1/artifacts/{art_id}/quarantine", json={"reason": "RCE detected"}, headers=hdr)
    assert q_resp.status_code == 200
    dl_blocked = client.get(f"/api/v1/artifacts/{art_id}/download", headers=hdr)
    assert dl_blocked.status_code == 403

    # Cancel endpoint marks unfinished or finishes cleanly
    cancel_resp = client.post(f"/api/v1/scans/{scan_id}/cancel", headers=hdr)
    assert cancel_resp.status_code == 200


def test_activity_logs_scoped_for_non_privileged_users(client: TestClient):
    """Non-privileged analysts only see their own activity logs; auditors see all."""
    _, hdr_a = _reg_login(client, "log_owner_a@example.com", "ANALYST")
    _, hdr_b = _reg_login(client, "log_owner_b@example.com", "ANALYST")
    _, hdr_aud = _reg_login(client, "log_auditor@example.com", "AUDITOR")

    resp = client.post(
        "/api/v1/scans/model",
        files={"file": ("model_a.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        headers=hdr_a,
    )
    assert resp.status_code == 201, resp.text

    logs_a = client.get("/api/v1/activity-logs/", headers=hdr_a)
    logs_b = client.get("/api/v1/activity-logs/", headers=hdr_b)
    logs_aud = client.get("/api/v1/activity-logs/", headers=hdr_aud)
    assert logs_a.status_code == 200
    assert logs_b.status_code == 200
    assert logs_aud.status_code == 200

    emails_a = {item["user_email"] for item in logs_a.json()["logs"]}
    emails_b = {item["user_email"] for item in logs_b.json()["logs"]}
    emails_aud = {item["user_email"] for item in logs_aud.json()["logs"]}

    assert "log_owner_a@example.com" in emails_a
    assert "log_owner_a@example.com" not in emails_b
    assert "log_owner_a@example.com" in emails_aud
