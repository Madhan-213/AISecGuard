"""
Phase 2: Advanced Supply Chain Visual Explorer Tests.
Covers:
  - Enriched lineage node payloads (risk_score, findings list, unresolved count,
    integrity_failed, missing_provenance, source_url, Ed25519 signature status)
  - Real backend Graph Overview summary counts
  - Global workspace graph endpoint (/api/v1/lineage/graph) & empty lineage handling
  - Cross-tenant isolation on global lineage graph
  - Integration between Phase 1 finding resolution and Phase 2 unresolved counts
"""

from __future__ import annotations

import io
from fastapi.testclient import TestClient

from tests.conftest import make_suspicious_pickle_bytes
from tests.supply_chain_helpers import SAFE_CSV, SAFE_PICKLE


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


def test_enriched_lineage_nodes_findings_and_global_graph(client: TestClient):
    """Enriched node telemetry, summary stats, global graph, and Phase 1 integration work end-to-end."""
    _, hdr_a = _reg_login(client, "sc_owner_a@example.com", "ANALYST")
    _, hdr_b = _reg_login(client, "sc_owner_b@example.com", "ANALYST")

    # Empty lineage graph initially
    empty_g = client.get("/api/v1/lineage/graph", headers=hdr_a)
    assert empty_g.status_code == 200
    assert empty_g.json()["nodes"] == []
    assert empty_g.json()["edges"] == []
    assert empty_g.json()["summary"]["total_artifacts"] == 0

    # Upload dataset (no source_url/expected_sha256 -> missing_provenance=True), evil model, and dependency manifest
    ds_up = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("train.csv", io.BytesIO(SAFE_CSV), "text/csv")},
        headers=hdr_a,
    ).json()
    mdl_up = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("model.pkl", io.BytesIO(make_suspicious_pickle_bytes()), "application/octet-stream")},
        data={"source_url": "https://huggingface.co/org/model"},
        headers=hdr_a,
    ).json()
    dep_up = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("requirements.txt", io.BytesIO(b"numpy\n"), "text/plain")},
        headers=hdr_a,
    ).json()

    # Link: train.csv -> TRAINED_ON -> model.pkl ; requirements.txt -> DEPENDS_ON -> model.pkl
    assert client.post(
        "/api/v1/lineage",
        json={"parent_id": ds_up["id"], "child_id": mdl_up["id"], "relation": "TRAINED_ON"},
        headers=hdr_a,
    ).status_code == 201
    assert client.post(
        "/api/v1/lineage",
        json={"parent_id": dep_up["id"], "child_id": mdl_up["id"], "relation": "DEPENDS_ON"},
        headers=hdr_a,
    ).status_code == 201

    # Scan model & dataset
    client.post("/api/v1/scans/?sync=true", json={"artifact_id": ds_up["id"]}, headers=hdr_a)
    mdl_scan = client.post("/api/v1/scans/?sync=true", json={"artifact_id": mdl_up["id"]}, headers=hdr_a).json()

    # Query focused lineage around model
    foc = client.get(f"/api/v1/artifacts/{mdl_up['id']}/lineage", headers=hdr_a)
    assert foc.status_code == 200, foc.text
    foc_data = foc.json()
    assert foc_data["root_id"] == mdl_up["id"]
    assert foc_data["summary"]["total_artifacts"] == 3
    assert foc_data["summary"]["total_relationships"] == 2
    assert foc_data["summary"]["models"] == 1
    assert foc_data["summary"]["datasets"] == 1
    assert foc_data["summary"]["dependencies"] == 1

    by_id = {n["id"]: n for n in foc_data["nodes"]}
    mdl_node = by_id[mdl_up["id"]]
    ds_node = by_id[ds_up["id"]]

    assert mdl_node["risk_level"] == mdl_scan["risk_level"]
    assert mdl_node["risk_score"] == mdl_scan["risk_score"]
    assert mdl_node["findings_count"] >= 2
    assert mdl_node["unresolved_findings_count"] == mdl_node["findings_count"]
    assert mdl_node["missing_provenance"] is False
    assert ds_node["missing_provenance"] is True

    # Resolving a finding in Phase 1 Investigation Workspace reduces Phase 2 unresolved_findings_count
    target_finding_id = mdl_node["findings"][0]["id"]
    client.patch(
        f"/api/v1/investigations/{target_finding_id}/status",
        json={"status": "RESOLVED", "reason": "Triaged"},
        headers=hdr_a,
    )

    # Query global workspace lineage graph for owner A vs isolated owner B
    glob_a = client.get("/api/v1/lineage/graph", headers=hdr_a).json()
    assert len(glob_a["nodes"]) == 3
    assert len(glob_a["edges"]) == 2
    glob_mdl = next(n for n in glob_a["nodes"] if n["id"] == mdl_up["id"])
    assert glob_mdl["unresolved_findings_count"] == mdl_node["findings_count"] - 1

    # Another analyst cannot see owner A's linked artifacts in global graph
    glob_b = client.get("/api/v1/lineage/graph", headers=hdr_b).json()
    assert glob_b["nodes"] == []
    assert glob_b["edges"] == []


def test_lineage_integrity_failure_flag_on_node(client: TestClient):
    """Expected SHA-256 mismatch marks integrity_failed=True on the lineage graph node."""
    _, hdr = _reg_login(client, "sc_int@example.com", "ANALYST")

    ds = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("data.csv", io.BytesIO(SAFE_CSV), "text/csv")},
        headers=hdr,
    ).json()
    mdl = client.post(
        "/api/v1/artifacts/upload",
        files={"file": ("m_int.pkl", io.BytesIO(SAFE_PICKLE), "application/octet-stream")},
        data={"expected_sha256": "0" * 64},
        headers=hdr,
    ).json()
    client.post(
        "/api/v1/lineage",
        json={"parent_id": ds["id"], "child_id": mdl["id"], "relation": "TRAINED_ON"},
        headers=hdr,
    )
    client.post("/api/v1/scans/?sync=true", json={"artifact_id": mdl["id"]}, headers=hdr)

    graph = client.get(f"/api/v1/artifacts/{mdl['id']}/lineage", headers=hdr).json()
    mdl_node = next(n for n in graph["nodes"] if n["id"] == mdl["id"])
    assert mdl_node["integrity_failed"] is True
    assert mdl_node["integrity_status"] == "FAILED"
    assert graph["summary"]["integrity_failed_artifacts"] >= 1
