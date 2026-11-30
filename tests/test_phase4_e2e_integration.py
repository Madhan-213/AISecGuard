"""
Phase 4: End-to-End Integration & Cross-Module Consistency Tests.
Validates the full connected workflow across Auth -> Upload -> Scan -> Progress SSE ->
Scan Results -> Investigation Workspace -> Supply Chain Explorer -> Reports & Dashboard Stats,
plus invalid inputs and unauthorized access enforcement.
"""

from __future__ import annotations

import io
from fastapi.testclient import TestClient

from tests.conftest import make_suspicious_pickle_bytes
from tests.supply_chain_helpers import SAFE_CSV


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


def test_phase4_complete_cross_module_workflow(client: TestClient):
    """Steps 1..15: Auth -> Upload -> Scan -> Progress SSE -> Investigation -> Supply Chain -> Reports & Stats."""
    # 1. Authenticate authorized analyst + secondary user for isolation checks
    _, hdr = _reg_login(client, "e2e_analyst@example.com", "ANALYST")
    _, intruder_hdr = _reg_login(client, "e2e_intruder@example.com", "ANALYST")

    # 2. Upload dataset & suspicious ML model
    ds = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("train_e2e.csv", io.BytesIO(SAFE_CSV), "text/csv")},
        data={"source_url": "https://example.org/datasets/train_e2e.csv"},
        headers=hdr,
    )
    assert ds.status_code == 201, ds.text
    ds_art = ds.json()

    mdl = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("prod_e2e.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        data={"source_url": "https://example.org/models/prod_e2e.pkl"},
        headers=hdr,
    )
    assert mdl.status_code == 201, mdl.text
    mdl_art = mdl.json()

    # Link train_e2e.csv -> TRAINED_ON -> prod_e2e.pkl
    link = client.post(
        "/api/v1/lineage",
        json={"parent_id": ds_art["id"], "child_id": mdl_art["id"], "relation": "TRAINED_ON"},
        headers=hdr,
    )
    assert link.status_code == 201

    # 3-5. Start scans, receive real progress via Bearer SSE, and verify persisted findings
    client.post("/api/v1/scans/?sync=true", json={"artifact_id": ds_art["id"]}, headers=hdr)
    sc = client.post("/api/v1/scans/?sync=true", json={"artifact_id": mdl_art["id"]}, headers=hdr)
    assert sc.status_code == 201, sc.text
    scan = sc.json()
    scan_id = scan["id"]
    assert scan["status"] == "COMPLETED"
    assert len(scan["findings"]) >= 1

    sse = client.get(f"/api/v1/scans/{scan_id}/status", headers=hdr)
    assert sse.status_code == 200
    assert "COMPLETED" in sse.text

    # 6. Open finding in Phase 1 Investigation Workspace & examine evidence
    finding_id = scan["findings"][0]["id"]
    ws_resp = client.get(f"/api/v1/investigations/{finding_id}", headers=hdr)
    assert ws_resp.status_code == 200
    ws = ws_resp.json()
    assert ws["artifact"]["id"] == mdl_art["id"]
    assert ws["scan"]["id"] == scan_id
    assert mdl_art["sha256"] in ws["evidence_context"]["hashes"]

    # 7-8. Add note + update status & remediation
    note_resp = client.post(
        f"/api/v1/investigations/{finding_id}/notes",
        json={"content": "Confirmed arbitrary callable opcode during E2E triage."},
        headers=hdr,
    )
    assert note_resp.status_code == 201

    st_resp = client.patch(
        f"/api/v1/investigations/{finding_id}/status",
        json={"status": "REMEDIATION_REQUIRED", "reason": "Requires SafeTensors re-export"},
        headers=hdr,
    )
    assert st_resp.status_code == 200
    rem_resp = client.patch(
        f"/api/v1/investigations/{finding_id}/remediation",
        json={"remediation_status": "REQUIRED", "summary": "Convert pickle weights"},
        headers=hdr,
    )
    assert rem_resp.status_code == 200

    # 9-10. Supply Chain Explorer reflects updated finding & links back to finding_id
    sc_graph = client.get("/api/v1/lineage/graph", headers=hdr)
    assert sc_graph.status_code == 200
    graph_data = sc_graph.json()
    assert graph_data["summary"]["total_artifacts"] == 2
    assert graph_data["summary"]["total_relationships"] == 1
    mdl_node = next(n for n in graph_data["nodes"] if n["id"] == mdl_art["id"])
    matched_finding = next(f for f in mdl_node["findings"] if f["id"] == finding_id)
    assert matched_finding["investigation_status"] == "REMEDIATION_REQUIRED"

    # Navigating back to finding preserves status, note, and remediation
    ws_back = client.get(f"/api/v1/investigations/{finding_id}", headers=hdr).json()
    assert ws_back["investigation"]["status"] == "REMEDIATION_REQUIRED"
    assert ws_back["investigation"]["remediation_status"] == "REQUIRED"
    assert len(ws_back["notes"]) == 1

    # 11. Reports (JSON & PDF) carry consistent scan, finding & investigation data
    rep_json = client.get(f"/api/v1/scans/{scan_id}/report?format=json", headers=hdr)
    assert rep_json.status_code == 200
    rep_data = rep_json.json()
    assert rep_data["artifact"]["id"] == mdl_art["id"]
    assert rep_data["scan"]["risk_score"] == scan["risk_score"]
    rep_finding = next(f for f in rep_data["findings"] if f["id"] == finding_id)
    assert rep_finding["investigation_status"] == "REMEDIATION_REQUIRED"
    assert rep_finding["remediation_status"] == "REQUIRED"

    rep_pdf = client.get(f"/api/v1/scans/{scan_id}/report?format=pdf", headers=hdr)
    assert rep_pdf.status_code == 200
    assert rep_pdf.headers["content-type"] == "application/pdf"

    # 12. Dashboard stats match actual persisted artifacts, scans, findings
    stats = client.get("/api/v1/stats/", headers=hdr)
    assert stats.status_code == 200
    s_data = stats.json()
    assert s_data["total_scans"] == 2
    assert s_data["total_findings"] == len(scan["findings"])

    # 13. Security checks: unauthenticated & cross-tenant isolation
    assert client.get(f"/api/v1/investigations/{finding_id}").status_code == 401
    assert client.get(f"/api/v1/investigations/{finding_id}", headers=intruder_hdr).status_code == 403
    assert client.get(f"/api/v1/scans/{scan_id}/report?format=json", headers=intruder_hdr).status_code == 403
    assert client.get(f"/api/v1/artifacts/{mdl_art['id']}/download", headers=intruder_hdr).status_code == 403
