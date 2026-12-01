from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.deps import get_current_user
from app.models.lab_reports import LabReport, LabReportValue
from app.models.user import User
from app.schemas.lab_reports import (
    LabReportRead,
    LabReportValueRead,
    LabReportValueWrite,
    TrendGroup,
)
from app.services.file_sniff import ALLOWED_CONTENT_TYPES, MAX_REPORT_BYTES, sniff_content_type
from app.services.report_trends import build_trends
from app.services.storage import Storage, get_storage

router = APIRouter(prefix="/reports", tags=["reports"])

_EXT_BY_CONTENT_TYPE = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "application/pdf": ".pdf",
}


async def _get_owned_report(db: AsyncSession, report_id: str, user_id: str) -> LabReport | None:
    return (
        await db.execute(
            select(LabReport).where(LabReport.id == report_id, LabReport.user_id == user_id)
        )
    ).scalar_one_or_none()


@router.get("", response_model=list[LabReportRead])
async def list_lab_reports(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[LabReport]:
    rows = (
        await db.execute(
            select(LabReport)
            .where(LabReport.user_id == current_user.id)
            .order_by(LabReport.test_date.desc())
        )
    ).scalars().all()
    return list(rows)


@router.get("/trends", response_model=list[TrendGroup])
async def get_report_trends(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TrendGroup]:
    rows = (
        await db.execute(select(LabReport).where(LabReport.user_id == current_user.id))
    ).scalars().all()
    return build_trends(list(rows))


@router.post("", response_model=LabReportRead, status_code=201)
async def upload_lab_report(
    file: UploadFile = File(...),
    test_date: date = Form(..., alias="testDate"),
    lab_name: str = Form(..., alias="labName"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    storage: Storage = Depends(get_storage),
) -> LabReport:
    data = await file.read()
    if len(data) > MAX_REPORT_BYTES:
        raise HTTPException(413, detail="File is larger than 10 MB")
    content_type = sniff_content_type(data)
    if content_type is None or content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(422, detail="File must be a JPG, PNG or PDF")

    report = LabReport(
        user_id=current_user.id,
        storage_key="",
        original_filename=file.filename or "report",
        content_type=content_type,
        size_bytes=len(data),
        test_date=test_date,
        lab_name=lab_name,
    )
    db.add(report)
    await db.flush()
    report.storage_key = f"{current_user.id}/{report.id}{_EXT_BY_CONTENT_TYPE[content_type]}"
    await storage.save(report.storage_key, data)
    await db.commit()
    await db.refresh(report, attribute_names=["values"])
    return report


@router.put("/{report_id}/values", response_model=list[LabReportValueRead])
async def set_lab_report_values(
    report_id: str,
    payload: list[LabReportValueWrite],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[LabReportValue]:
    report = await _get_owned_report(db, report_id, current_user.id)
    if report is None:
        raise HTTPException(404, detail="Lab report not found")
    report.values = [
        LabReportValue(
            test_type=v.test_type,
            value=v.value,
            unit=v.unit,
            normal_range_low=v.normal_range_low,
            normal_range_high=v.normal_range_high,
        )
        for v in payload
    ]
    await db.commit()
    await db.refresh(report, attribute_names=["values"])
    return report.values


@router.delete("/{report_id}", status_code=204)
async def delete_lab_report(
    report_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
    storage: Storage = Depends(get_storage),
) -> None:
    report = await _get_owned_report(db, report_id, current_user.id)
    if report is None:
        raise HTTPException(404, detail="Lab report not found")
    try:
        await storage.delete(report.storage_key)
    except FileNotFoundError:
        pass
    await db.delete(report)
    await db.commit()
