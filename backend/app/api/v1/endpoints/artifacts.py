"""
AISecGuard — Artifact API Endpoints
Week 3: Upload, list, and retrieve artifacts.

POST /api/v1/artifacts/upload — multipart upload with validation
GET  /api/v1/artifacts        — list all artifacts
GET  /api/v1/artifacts/{id}   — get single artifact
"""

import re
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.core.dependencies import (
    LOCAL_ANALYST_ID,
    assert_resource_access,
    get_analyst_or_admin,
    get_current_user,
)
from app.core.limiter import limiter
from app.core.config import settings
from app.models.artifact import Artifact
from app.models.user import User
from app.models.provenance import ProvenanceRecord
from app.models.activity_log import ActivityLog
from app.models.notification import Notification
from app.models.enums import ArtifactType, ArtifactStatus, UserRole
from app.schemas.artifact import ArtifactResponse, ArtifactListResponse
from app.services.policy_service import get_effective_max_upload_mb, is_policy_active
from app.utils.storage import build_safe_storage_path, save_upload_stream

router = APIRouter()

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

ALL_ALLOWED_EXTENSIONS: dict[str, ArtifactType] = {}

def _build_extension_map() -> dict[str, ArtifactType]:
    ext_map: dict[str, ArtifactType] = {}
    for ext in settings.ALLOWED_MODEL_EXTENSIONS:
        ext_map[ext.lower()] = ArtifactType.MODEL
    for ext in settings.ALLOWED_DATASET_EXTENSIONS:
        ext_map[ext.lower()] = ArtifactType.DATASET
    for ext in settings.ALLOWED_DEPENDENCY_EXTENSIONS:
        ext_map[ext.lower()] = ArtifactType.DEPENDENCY
    return ext_map


def _get_extension_map() -> dict[str, ArtifactType]:
    return _build_extension_map()


# ---------------------------------------------------------------------------
# POST /upload
# ---------------------------------------------------------------------------

@router.post(
    "/upload",
    response_model=ArtifactResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload an AI/ML artifact",
    description=(
        "Upload a model, dataset, or dependency file for security scanning. "
        "The file is stored safely with a UUID-based name. "
        "SHA-256 is computed immediately. "
        "The original filename is preserved in metadata only."
    ),
)
@limiter.limit("30/minute")
async def upload_artifact(
    request: Request,
    file: UploadFile = File(..., description="The artifact file to upload"),
    source_url: str | None = Form(None, description="Optional URL where artifact was obtained"),
    expected_sha256: str | None = Form(
        None, description="Optional SHA-256 the file should have (e.g. as published by the model hub)"
    ),
    current_user: User = Depends(get_analyst_or_admin),
    db: Session = Depends(get_db),
):
    """Upload an artifact and create its provenance baseline."""
    # --- Input validation ---
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is required.",
        )

    original_filename = file.filename

    if is_policy_active(db, "require_provenance_hash", default=False) and not expected_sha256:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Active security policy requires expected_sha256 during artifact upload.",
        )

    if expected_sha256:
        expected_sha256 = expected_sha256.strip().lower()
        if not re.fullmatch(r"[0-9a-f]{64}", expected_sha256):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="expected_sha256 must be 64 hexadecimal characters.",
            )
    ext = Path(original_filename).suffix.lower()

    ext_map = _get_extension_map()

    if ext not in ext_map:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported file extension: {ext!r}. "
                f"Allowed extensions: {sorted(ext_map.keys())}"
            ),
        )

    # --- Determine artifact type ---
    artifact_type = ext_map[ext]

    # --- Stream upload directly to safe storage with size cap + incremental SHA-256 ---
    max_mb = get_effective_max_upload_mb(db)
    max_bytes = max_mb * 1024 * 1024
    safe_filename, storage_path = build_safe_storage_path(original_filename)
    file_size, sha256 = await save_upload_stream(file, storage_path, max_bytes=max_bytes)

    # --- Persist Artifact ---
    artifact = Artifact(
        id=str(uuid.uuid4()),
        filename=safe_filename,
        original_filename=original_filename,
        artifact_type=artifact_type.value,
        file_size=file_size,
        file_extension=ext,
        sha256=sha256,
        storage_path=storage_path,
        status=ArtifactStatus.PENDING_SCAN.value,
        user_id=current_user.id if current_user else None,
    )
    db.add(artifact)

    # --- Persist ProvenanceRecord (baseline) ---
    provenance = ProvenanceRecord(
        id=str(uuid.uuid4()),
        artifact_id=artifact.id,
        source_url=source_url,
        sha256_hash=sha256,
        expected_sha256=expected_sha256 or None,
        file_size=file_size,
        uploader_id=current_user.id if current_user else None,
    )
    db.add(provenance)

    # Activity log and Notification
    act_log = ActivityLog(
        user_id=current_user.id if current_user else None,
        user_email=current_user.email if current_user else "anonymous",
        action="ARTIFACT_UPLOAD",
        entity_type="ARTIFACT",
        entity_id=artifact.id,
        details=f"Uploaded {original_filename} ({artifact_type.value}, {file_size} bytes)",
    )
    db.add(act_log)

    notif = Notification(
        user_id=current_user.id if current_user else None,
        title="Artifact Uploaded",
        message=f"Artifact '{original_filename}' uploaded successfully and queued for analysis.",
        severity="INFO",
        link="/scans",
    )
    db.add(notif)

    db.commit()
    db.refresh(artifact)

    return artifact


def compute_sha256_bytes_local(data: bytes) -> str:
    """SHA-256 of bytes — imported inline to avoid circular dependency issues."""
    import hashlib
    return hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------------------
# GET /
# ---------------------------------------------------------------------------

@router.get(
    "/",
    response_model=ArtifactListResponse,
    summary="List all uploaded artifacts",
)
def list_artifacts(
    skip: int = 0,
    limit: int = 50,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return a paginated list of all uploaded artifacts for the authenticated user."""
    from sqlalchemy import select, func

    query = select(Artifact)
    count_query = select(func.count(Artifact.id))
    privileged_roles = {UserRole.ADMIN.value, UserRole.SUPER_ADMIN.value, UserRole.AUDITOR.value}
    if current_user and current_user.id != LOCAL_ANALYST_ID and current_user.role not in privileged_roles:
        query = query.where(Artifact.user_id == current_user.id)
        count_query = count_query.where(Artifact.user_id == current_user.id)

    total = db.execute(count_query).scalar_one()
    artifacts = db.execute(
        query.offset(skip).limit(limit).order_by(Artifact.uploaded_at.desc())
    ).scalars().all()

    return ArtifactListResponse(total=total, artifacts=list(artifacts))


# ---------------------------------------------------------------------------
# GET /{artifact_id}
# ---------------------------------------------------------------------------

@router.get(
    "/{artifact_id}",
    response_model=ArtifactResponse,
    summary="Get a single artifact by ID",
)
def get_artifact(
    artifact_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve a single artifact by its UUID."""
    artifact = db.get(Artifact, artifact_id)
    if artifact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artifact not found: {artifact_id}",
        )
    assert_resource_access(current_user, artifact.user_id, action="view")
    return artifact


@router.get(
    "/{artifact_id}/download",
    summary="Download an artifact binary (blocked while quarantined)",
)
def download_artifact(
    artifact_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Download an artifact's raw file if it is not quarantined."""
    artifact = db.get(Artifact, artifact_id)
    if artifact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artifact not found: {artifact_id}",
        )
    assert_resource_access(current_user, artifact.user_id, action="download")

    if artifact.status == ArtifactStatus.QUARANTINED.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Artifact is quarantined and cannot be downloaded.",
        )

    storage_file = Path(artifact.storage_path)
    if not storage_file.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored artifact file could not be located on disk.",
        )

    safe_download_name = (
        Path(artifact.original_filename or "artifact.bin")
        .name.replace('"', "")
        .replace("\r", "")
        .replace("\n", "")
        or "artifact.bin"
    )
    return FileResponse(
        path=str(storage_file),
        filename=safe_download_name,
        media_type="application/octet-stream",
    )


# ---------------------------------------------------------------------------
# DELETE /{artifact_id}
# ---------------------------------------------------------------------------

@router.delete(
    "/{artifact_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an artifact and its physical file",
)
def delete_artifact(
    artifact_id: str,
    current_user: User = Depends(get_analyst_or_admin),
    db: Session = Depends(get_db),
):
    """
    Permanently delete an artifact, its stored file on disk, and all associated scans.
    """
    artifact = db.get(Artifact, artifact_id)
    if artifact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Artifact not found: {artifact_id}",
        )

    assert_resource_access(current_user, artifact.user_id, allow_auditor=False, action="delete")

    # Delete physical file from disk
    try:
        storage_file = Path(artifact.storage_path)
        if storage_file.is_file():
            storage_file.unlink(missing_ok=True)
    except Exception:
        pass

    art_name = artifact.original_filename
    art_id = artifact.id

    db.delete(artifact)

    del_log = ActivityLog(
        user_id=current_user.id if current_user else None,
        user_email=current_user.email if current_user else "admin",
        action="ARTIFACT_DELETED",
        entity_type="ARTIFACT",
        entity_id=art_id,
        details=f"Deleted artifact '{art_name}' and purged underlying storage",
    )
    db.add(del_log)
    db.commit()
    return None
