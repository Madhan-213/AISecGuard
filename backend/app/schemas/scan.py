"""
AISecGuard — Scan & Finding Pydantic Schemas
Week 3: Request/response models for scan and finding API endpoints.
"""

from typing import Optional
from pydantic import BaseModel, ConfigDict
from app.models.enums import ScanStatus, RiskLevel, FindingType, FindingSeverity
from app.utils.datetime_utils import UtcDatetime


class ScanRequest(BaseModel):
    """Request body for creating a scan."""
    artifact_id: str


class FindingResponse(BaseModel):
    """Response schema for a single finding."""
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
    investigation_status: Optional[str] = "OPEN"


class ScanResponse(BaseModel):
    """Response schema for a single scan (without findings)."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    artifact_id: str
    scan_type: str
    status: ScanStatus
    risk_level: RiskLevel
    risk_score: int = 0
    started_at: Optional[UtcDatetime] = None
    completed_at: Optional[UtcDatetime] = None
    job_id: Optional[str] = None
    user_id: Optional[str] = None
    current_phase: Optional[str] = None
    progress_message: Optional[str] = None
    error_message: Optional[str] = None
    cancel_requested: bool = False
    phase_history: list[dict] = []


class ScanDetailResponse(BaseModel):
    """Response schema for a scan including its findings."""
    model_config = ConfigDict(from_attributes=True)

    id: str
    artifact_id: str
    scan_type: str
    status: ScanStatus
    risk_level: RiskLevel
    risk_score: int = 0
    started_at: Optional[UtcDatetime] = None
    completed_at: Optional[UtcDatetime] = None
    user_id: Optional[str] = None
    current_phase: Optional[str] = None
    progress_message: Optional[str] = None
    error_message: Optional[str] = None
    cancel_requested: bool = False
    phase_history: list[dict] = []
    findings: list[FindingResponse] = []
    job_id: Optional[str] = None


class ScanListResponse(BaseModel):
    """Response schema for scan list."""
    total: int
    scans: list[ScanResponse]


class FindingListResponse(BaseModel):
    """Response schema for finding list."""
    total: int
    findings: list[FindingResponse]
