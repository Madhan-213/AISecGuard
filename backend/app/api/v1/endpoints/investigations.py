"""
AISecGuard — Finding Investigation Workspace API Endpoints (Phase 1)

Routes:
  GET   /api/v1/investigations/{finding_id}              Retrieve complete investigation workspace
  PATCH /api/v1/investigations/{finding_id}/status       Update investigation workflow status
  GET   /api/v1/investigations/{finding_id}/notes        List chronological analyst notes
  POST  /api/v1/investigations/{finding_id}/notes        Append an analyst note
  PATCH /api/v1/investigations/{finding_id}/remediation  Update remediation status & summary
  POST  /api/v1/investigations/{finding_id}/verify       Trigger re-scan verification for the finding
  GET   /api/v1/investigations/{finding_id}/timeline     Retrieve chronological investigation timeline
"""

from typing import Optional
from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_analyst_or_admin, get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.investigation import (
    InvestigationNoteCreate,
    InvestigationNoteResponse,
    InvestigationStatusUpdate,
    InvestigationTimelineEventResponse,
    InvestigationWorkspaceResponse,
    RemediationUpdate,
    VerificationRequestResponse,
)
from app.services import investigation_service

router = APIRouter()


@router.get(
    "/{finding_id}",
    response_model=InvestigationWorkspaceResponse,
    summary="Retrieve investigation workspace details for a security finding",
)
def get_investigation_workspace(
    finding_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return investigation_service.get_workspace(db, finding_id, current_user)


@router.patch(
    "/{finding_id}/status",
    response_model=InvestigationWorkspaceResponse,
    summary="Update investigation status for a finding",
)
def update_investigation_status(
    finding_id: str,
    body: InvestigationStatusUpdate,
    current_user: User = Depends(get_analyst_or_admin),
    db: Session = Depends(get_db),
):
    return investigation_service.update_status(db, finding_id, body, current_user)


@router.get(
    "/{finding_id}/notes",
    response_model=list[InvestigationNoteResponse],
    summary="List chronological analyst notes for a finding",
)
def get_investigation_notes(
    finding_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return investigation_service.list_notes(db, finding_id, current_user)


@router.post(
    "/{finding_id}/notes",
    response_model=InvestigationNoteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a chronological analyst investigation note",
)
def create_investigation_note(
    finding_id: str,
    body: InvestigationNoteCreate,
    current_user: User = Depends(get_analyst_or_admin),
    db: Session = Depends(get_db),
):
    return investigation_service.add_note(db, finding_id, body, current_user)


@router.patch(
    "/{finding_id}/remediation",
    response_model=InvestigationWorkspaceResponse,
    summary="Update remediation status and action summary for a finding",
)
def update_finding_remediation(
    finding_id: str,
    body: RemediationUpdate,
    current_user: User = Depends(get_analyst_or_admin),
    db: Session = Depends(get_db),
):
    return investigation_service.update_remediation(db, finding_id, body, current_user)


@router.post(
    "/{finding_id}/verify",
    response_model=VerificationRequestResponse,
    summary="Request an actual re-scan to verify finding remediation",
)
def verify_finding_remediation(
    finding_id: str,
    background_tasks: BackgroundTasks,
    sync: Optional[bool] = Query(None, description="Force synchronous re-scan execution if True"),
    current_user: User = Depends(get_analyst_or_admin),
    db: Session = Depends(get_db),
):
    return investigation_service.request_verification_rescan(
        db,
        finding_id,
        current_user,
        sync=sync,
        background_tasks=background_tasks,
    )


@router.get(
    "/{finding_id}/timeline",
    response_model=list[InvestigationTimelineEventResponse],
    summary="Retrieve chronological investigation audit timeline",
)
def get_investigation_timeline(
    finding_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return investigation_service.get_timeline(db, finding_id, current_user)
