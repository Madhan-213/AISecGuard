"""
AISecGuard — Investigation Workspace Pydantic Schemas (Phase 1)
Request/response validation schemas for investigation state, evidence context,
chronological analyst notes, remediation tracking, and timeline events.
"""

from typing import Any, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.utils.datetime_utils import UtcDatetime

from app.models.enums import (
    ArtifactStatus,
    ArtifactType,
    FindingSeverity,
    FindingType,
    InvestigationStatus,
    RemediationStatus,
    RiskLevel,
    ScanStatus,
    VerificationStatus,
)


class InvestigationStatusUpdate(BaseModel):
    """PATCH /api/v1/investigations/{finding_id}/status request payload."""
    status: InvestigationStatus
    reason: Optional[str] = Field(None, max_length=1000)


class InvestigationNoteCreate(BaseModel):
    """POST /api/v1/investigations/{finding_id}/notes request payload."""
    content: str = Field(..., min_length=1, max_length=5000)

    @field_validator("content")
    @classmethod
    def validate_non_empty(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Note content cannot be empty.")
        return trimmed


class RemediationUpdate(BaseModel):
    """PATCH /api/v1/investigations/{finding_id}/remediation request payload."""
    remediation_status: RemediationStatus
    summary: Optional[str] = Field(None, max_length=2000)


class InvestigationFindingDetail(BaseModel):
    """Core finding attributes displayed in the Investigation Workspace."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    scan_id: str
    rule_id: Optional[str] = None
    finding_type: FindingType
    severity: FindingSeverity
    title: str
    description: str
    evidence: Optional[str] = None
    recommendation: Optional[str] = None
    created_at: UtcDatetime
    investigation_status: str = InvestigationStatus.OPEN.value


class TechnicalEvidenceContext(BaseModel):
    """Structured read-only technical evidence extracted for analyst inspection."""
    has_evidence: bool
    evidence_format: str  # "json" | "text" | "none"
    formatted_evidence: Optional[str] = None
    parsed_json: Any = None
    summary: str
    affected_component: Optional[str] = None
    safe_file_reference: Optional[str] = None
    scanner_rule: Optional[str] = None
    hashes: list[str] = Field(default_factory=list)
    metadata: dict[str, str] = Field(default_factory=dict)


class InvestigationScanSummary(BaseModel):
    """Summary of the originating scan."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    artifact_id: str
    scan_type: str
    status: ScanStatus
    risk_level: RiskLevel
    risk_score: int = 0
    started_at: Optional[UtcDatetime] = None
    completed_at: Optional[UtcDatetime] = None


class InvestigationArtifactSummary(BaseModel):
    """Summary of the affected artifact."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    original_filename: str
    artifact_type: ArtifactType
    file_size: int
    file_extension: str
    sha256: str
    status: ArtifactStatus
    uploaded_at: UtcDatetime


class InvestigationProvenanceSummary(BaseModel):
    """Integrity, provenance, signature, and lineage summary for the artifact."""
    source_url: Optional[str] = None
    sha256_hash: Optional[str] = None
    expected_sha256: Optional[str] = None
    expected_hash_matches: Optional[bool] = None
    signature_present: bool = False
    signature_valid: Optional[bool] = None
    signed_by: Optional[str] = None
    signed_at: Optional[UtcDatetime] = None
    lineage_parent_count: int = 0
    lineage_child_count: int = 0


class InvestigationStateResponse(BaseModel):
    """Persisted investigation workflow state for the finding."""
    id: Optional[str] = None
    finding_id: str
    status: InvestigationStatus = InvestigationStatus.OPEN
    remediation_status: RemediationStatus = RemediationStatus.NOT_STARTED
    remediation_summary: Optional[str] = None
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    verification_scan_id: Optional[str] = None
    opened_by_email: Optional[str] = None
    updated_by_email: Optional[str] = None
    opened_at: Optional[UtcDatetime] = None
    remediation_updated_at: Optional[UtcDatetime] = None
    verified_at: Optional[UtcDatetime] = None
    updated_at: Optional[UtcDatetime] = None


class InvestigationNoteResponse(BaseModel):
    """Chronological analyst note record."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    finding_id: str
    author_user_id: Optional[str] = None
    author_name: Optional[str] = None
    author_email: Optional[str] = None
    content: str
    created_at: UtcDatetime


class InvestigationTimelineEventResponse(BaseModel):
    """Chronological audit timeline entry."""
    id: str
    event_type: str
    title: str
    details: Optional[str] = None
    actor_name: Optional[str] = None
    actor_email: Optional[str] = None
    timestamp: UtcDatetime


class InvestigationWorkspaceResponse(BaseModel):
    """Complete hydrated Investigation Workspace payload for /investigations/:findingId."""
    finding: InvestigationFindingDetail
    evidence_context: TechnicalEvidenceContext
    scan: InvestigationScanSummary
    artifact: InvestigationArtifactSummary
    provenance: InvestigationProvenanceSummary
    investigation: InvestigationStateResponse
    notes: list[InvestigationNoteResponse] = Field(default_factory=list)
    timeline: list[InvestigationTimelineEventResponse] = Field(default_factory=list)


class VerificationRequestResponse(BaseModel):
    """Response after triggering a verification re-scan on the affected artifact."""
    workspace: InvestigationWorkspaceResponse
    verification_scan_id: str
    scan_status: ScanStatus
    message: str
