from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import Admin, Customer, VaccinationRecord
from app.schemas import VaccinationCreate, VaccinationOut, VaccinationUpdate
from app.security import get_current_admin

router = APIRouter(prefix="/api/vaccinations", tags=["Vaccinations (Admin Only)"])
settings = get_settings()

ALLOWED_CERT_EXTS = {".pdf", ".jpg", ".jpeg", ".png", ".webp"}


def serialize_vax(v: VaccinationRecord) -> VaccinationOut:
    return VaccinationOut(
        id=v.id,
        customer_id=v.customer_id,
        customer_code=v.customer.customer_code,
        customer_name=v.customer.full_name,
        room_number=v.customer.room.room_number if v.customer.room else None,
        vaccine_name=v.vaccine_name,
        vaccination_date=v.vaccination_date,
        doses_taken=v.doses_taken,
        next_dose_date=v.next_dose_date,
        status=v.status,
        certificate_filename=v.certificate_filename,
        certificate_original_name=v.certificate_original_name,
        notes=v.notes,
        created_at=v.created_at,
    )


@router.get("", response_model=list[VaccinationOut])
def list_vaccinations(
    search: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    customer_id: int | None = Query(None),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(VaccinationRecord).options(
        joinedload(VaccinationRecord.customer).joinedload(Customer.room)
    )
    if customer_id:
        q = q.filter(VaccinationRecord.customer_id == customer_id)
    if status_filter and status_filter != "all":
        q = q.filter(VaccinationRecord.status == status_filter)
    rows = q.order_by(VaccinationRecord.vaccination_date.desc(), VaccinationRecord.id.desc()).all()
    if search:
        s = search.strip().lower()
        rows = [
            v for v in rows
            if s in v.customer.full_name.lower()
            or s in v.vaccine_name.lower()
            or s in v.customer.customer_code.lower()
        ]
    return [serialize_vax(v) for v in rows]


@router.post("", response_model=VaccinationOut, status_code=status.HTTP_201_CREATED)
def create_vaccination(
    payload: VaccinationCreate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")
    if payload.next_dose_date and payload.next_dose_date < payload.vaccination_date:
        raise HTTPException(status_code=400, detail="Next dose date cannot be earlier than vaccination date.")

    v = VaccinationRecord(
        customer_id=payload.customer_id,
        vaccine_name=payload.vaccine_name.strip(),
        vaccination_date=payload.vaccination_date,
        doses_taken=payload.doses_taken,
        next_dose_date=payload.next_dose_date,
        status=payload.status,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(v)
    db.commit()
    loaded = (
        db.query(VaccinationRecord)
        .options(joinedload(VaccinationRecord.customer).joinedload(Customer.room))
        .filter(VaccinationRecord.id == v.id)
        .first()
    )
    return serialize_vax(loaded)


@router.put("/{record_id}", response_model=VaccinationOut)
def update_vaccination(
    record_id: int,
    payload: VaccinationUpdate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    v = db.query(VaccinationRecord).filter(VaccinationRecord.id == record_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vaccination record not found.")

    for field in ["vaccine_name", "vaccination_date", "doses_taken", "next_dose_date", "status", "notes"]:
        val = getattr(payload, field)
        if val is not None:
            setattr(v, field, val.strip() if isinstance(val, str) else val)

    if v.next_dose_date and v.next_dose_date < v.vaccination_date:
        raise HTTPException(status_code=400, detail="Next dose date cannot be earlier than vaccination date.")

    db.commit()
    loaded = (
        db.query(VaccinationRecord)
        .options(joinedload(VaccinationRecord.customer).joinedload(Customer.room))
        .filter(VaccinationRecord.id == v.id)
        .first()
    )
    return serialize_vax(loaded)


@router.delete("/{record_id}")
def delete_vaccination(
    record_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    v = db.query(VaccinationRecord).filter(VaccinationRecord.id == record_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vaccination record not found.")
    if v.certificate_filename:
        p = settings.upload_path / "certificates" / v.certificate_filename
        p.unlink(missing_ok=True)
    db.delete(v)
    db.commit()
    return {"message": "Vaccination record deleted."}


@router.post("/{record_id}/certificate", response_model=VaccinationOut)
async def upload_certificate(
    record_id: int,
    file: UploadFile = File(...),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    v = db.query(VaccinationRecord).filter(VaccinationRecord.id == record_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vaccination record not found.")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_CERT_EXTS:
        raise HTTPException(status_code=400, detail="Only PDF, JPG, JPEG, PNG, or WEBP certificates are allowed.")
    data = await file.read()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=400, detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB}MB limit.")

    if v.certificate_filename:
        old = settings.upload_path / "certificates" / v.certificate_filename
        old.unlink(missing_ok=True)

    filename = f"vax_{v.id}_{uuid.uuid4().hex[:10]}{ext}"
    dest = settings.upload_path / "certificates" / filename
    dest.write_bytes(data)
    v.certificate_filename = filename
    v.certificate_original_name = Path(file.filename or filename).name
    db.commit()

    loaded = (
        db.query(VaccinationRecord)
        .options(joinedload(VaccinationRecord.customer).joinedload(Customer.room))
        .filter(VaccinationRecord.id == v.id)
        .first()
    )
    return serialize_vax(loaded)


@router.get("/{record_id}/certificate")
def download_certificate(
    record_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Protected admin-only health certificate download."""
    v = db.query(VaccinationRecord).filter(VaccinationRecord.id == record_id).first()
    if not v or not v.certificate_filename:
        raise HTTPException(status_code=404, detail="Certificate not found.")
    path = settings.upload_path / "certificates" / v.certificate_filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Certificate file missing.")
    return FileResponse(path, filename=v.certificate_original_name or v.certificate_filename)
