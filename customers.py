from calendar import monthrange
from datetime import date
from decimal import Decimal
from pathlib import Path
import uuid
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import Admin, Bed, Customer, Payment, Room, StayHistory
from app.schemas import (
    CheckoutRequest,
    CustomerCreate,
    CustomerOut,
    CustomerUpdate,
    RejoinRequest,
    StayHistoryOut,
)
from app.security import get_current_admin
from app.services.notifications import notify_new_customer, sync_overdue_statuses

router = APIRouter(prefix="/api/customers", tags=["Customers"])
settings = get_settings()

ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def _next_customer_code(db: Session) -> str:
    year = date.today().year
    prefix = f"PG-{year}-"
    existing = (
        db.query(Customer.customer_code)
        .filter(Customer.customer_code.like(f"{prefix}%"))
        .all()
    )
    max_seq = 0
    for (code,) in existing:
        try:
            seq = int(code.split("-")[-1])
            max_seq = max(max_seq, seq)
        except Exception:
            pass
    return f"{prefix}{max_seq + 1:04d}"


def _due_date_for_month(year: int, month: int, due_day: int) -> date:
    last_day = monthrange(year, month)[1]
    return date(year, month, min(due_day, last_day))


def _compute_fee_summary(customer: Customer) -> tuple[str, float]:
    today = date.today()
    cur_month = today.strftime("%Y-%m")
    pending_bal = Decimal("0.00")
    has_overdue = False
    has_partial = False
    has_pending = False
    cur_month_payment = None
    for p in customer.payments:
        due = Decimal(str(p.amount_due or 0))
        paid = Decimal(str(p.amount_paid or 0))
        bal = max(Decimal("0.00"), due - paid)
        if bal > 0:
            pending_bal += bal
            if p.status == "overdue" or p.due_date < today:
                has_overdue = True
            elif p.status == "partial":
                has_partial = True
            else:
                has_pending = True
        if p.billing_month == cur_month and p.payment_type == "rent":
            cur_month_payment = p

    if has_overdue:
        fee_status = "overdue"
    elif has_partial:
        fee_status = "partial"
    elif has_pending:
        fee_status = "pending"
    elif cur_month_payment and cur_month_payment.status == "paid":
        fee_status = "paid"
    elif customer.payments:
        fee_status = "paid"
    else:
        fee_status = "no_dues"

    return fee_status, float(pending_bal)


def serialize_customer(c: Customer) -> CustomerOut:
    end_dt = c.actual_checkout_date or date.today()
    duration = max(0, (end_dt - c.joining_date).days)
    fee_status, pending_balance = _compute_fee_summary(c)
    return CustomerOut(
        id=c.id,
        customer_code=c.customer_code,
        full_name=c.full_name,
        mobile=c.mobile,
        email=c.email,
        emergency_contact_name=c.emergency_contact_name,
        emergency_contact_number=c.emergency_contact_number,
        address=c.address,
        id_proof_type=c.id_proof_type,
        id_proof_number=c.id_proof_number,
        photo_filename=c.photo_filename,
        joining_date=c.joining_date,
        expected_checkout_date=c.expected_checkout_date,
        actual_checkout_date=c.actual_checkout_date,
        duration_days=duration,
        room_id=c.room_id,
        room_number=c.room.room_number if c.room else None,
        bed_id=c.bed_id,
        bed_number=c.bed.bed_number if c.bed else None,
        monthly_rent=float(c.monthly_rent or 0),
        security_deposit=float(c.security_deposit or 0),
        rent_due_day=c.rent_due_day,
        status=c.status,
        fee_status=fee_status,
        pending_balance=pending_balance,
        notes=c.notes,
        created_at=c.created_at,
    )


@router.get("", response_model=list[CustomerOut])
def list_customers(
    search: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status", pattern="^(active|former|all)$"),
    fee_status: str | None = Query(None),
    sort_by: str = Query("newest", pattern="^(newest|name|joining_date|room|rent|pending)$"),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sync_overdue_statuses(db)
    q = db.query(Customer).options(
        joinedload(Customer.room),
        joinedload(Customer.bed),
        joinedload(Customer.payments),
    )
    if status_filter in ("active", "former"):
        q = q.filter(Customer.status == status_filter)

    customers = q.all()
    if search:
        s = search.strip().lower()
        customers = [
            c for c in customers
            if s in c.full_name.lower()
            or s in c.mobile.lower()
            or s in c.customer_code.lower()
            or (c.room and s in c.room.room_number.lower())
        ]

    items = [serialize_customer(c) for c in customers]
    if fee_status and fee_status != "all":
        items = [i for i in items if i.fee_status == fee_status]

    if sort_by == "name":
        items.sort(key=lambda x: x.full_name.lower())
    elif sort_by == "joining_date":
        items.sort(key=lambda x: x.joining_date, reverse=True)
    elif sort_by == "room":
        items.sort(key=lambda x: (x.room_number or "ZZZ", x.bed_number or "ZZZ"))
    elif sort_by == "rent":
        items.sort(key=lambda x: x.monthly_rent, reverse=True)
    elif sort_by == "pending":
        items.sort(key=lambda x: x.pending_balance, reverse=True)
    else:
        items.sort(key=lambda x: x.id, reverse=True)
    return items


@router.get("/joining/overview")
def joining_overview(
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Data for the Joining Date & Checkout Management page."""
    today = date.today()
    customers = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed), joinedload(Customer.payments))
        .order_by(Customer.joining_date.desc())
        .all()
    )
    history = (
        db.query(StayHistory)
        .options(joinedload(StayHistory.customer))
        .order_by(StayHistory.event_date.desc(), StayHistory.id.desc())
        .limit(100)
        .all()
    )
    upcoming_checkouts = [
        serialize_customer(c)
        for c in customers
        if c.status == "active" and c.expected_checkout_date and c.expected_checkout_date >= today
    ]
    upcoming_checkouts.sort(key=lambda x: x.expected_checkout_date)

    return {
        "customers": [serialize_customer(c) for c in customers],
        "upcoming_checkouts": upcoming_checkouts,
        "history": [
            {
                "id": h.id,
                "customer_id": h.customer_id,
                "customer_code": h.customer.customer_code,
                "customer_name": h.customer.full_name,
                "room_number_snapshot": h.room_number_snapshot,
                "bed_number_snapshot": h.bed_number_snapshot,
                "event_type": h.event_type,
                "event_date": h.event_date.isoformat(),
                "expected_checkout_date": h.expected_checkout_date.isoformat() if h.expected_checkout_date else None,
                "monthly_rent_snapshot": float(h.monthly_rent_snapshot or 0),
                "notes": h.notes,
            }
            for h in history
        ],
    }


@router.get("/{customer_id}")
def get_customer_detail(
    customer_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sync_overdue_statuses(db)
    c = (
        db.query(Customer)
        .options(
            joinedload(Customer.room),
            joinedload(Customer.bed),
            joinedload(Customer.payments).joinedload(Payment.transactions),
            joinedload(Customer.stay_history),
            joinedload(Customer.vaccinations),
        )
        .filter(Customer.id == customer_id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")

    today = date.today()
    return {
        "customer": serialize_customer(c),
        "stay_history": [
            StayHistoryOut(
                id=h.id,
                room_number_snapshot=h.room_number_snapshot,
                bed_number_snapshot=h.bed_number_snapshot,
                event_type=h.event_type,
                event_date=h.event_date,
                expected_checkout_date=h.expected_checkout_date,
                monthly_rent_snapshot=float(h.monthly_rent_snapshot or 0),
                notes=h.notes,
                created_at=h.created_at,
            )
            for h in c.stay_history
        ],
        "payments": [
            {
                "id": p.id,
                "receipt_number": p.receipt_number,
                "billing_month": p.billing_month,
                "payment_type": p.payment_type,
                "amount_due": float(p.amount_due or 0),
                "amount_paid": float(p.amount_paid or 0),
                "pending_balance": float(max(Decimal("0"), Decimal(str(p.amount_due or 0)) - Decimal(str(p.amount_paid or 0)))),
                "due_date": p.due_date.isoformat(),
                "payment_date": p.payment_date.isoformat() if p.payment_date else None,
                "payment_method": p.payment_method,
                "transaction_reference": p.transaction_reference,
                "status": p.status,
                "is_confirmed": p.is_confirmed,
                "is_overdue": p.status == "overdue" or (p.due_date < today and p.status != "paid"),
            }
            for p in c.payments
        ],
        "vaccinations": [
            {
                "id": v.id,
                "vaccine_name": v.vaccine_name,
                "vaccination_date": v.vaccination_date.isoformat(),
                "doses_taken": v.doses_taken,
                "next_dose_date": v.next_dose_date.isoformat() if v.next_dose_date else None,
                "status": v.status,
                "certificate_filename": v.certificate_filename,
                "certificate_original_name": v.certificate_original_name,
                "notes": v.notes,
            }
            for v in c.vaccinations
        ],
    }


@router.post("", response_model=CustomerOut, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    dup = db.query(Customer).filter(Customer.mobile == payload.mobile).first()
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A customer with mobile number {payload.mobile} already exists ({dup.customer_code} - {dup.full_name}).",
        )
    if payload.expected_checkout_date and payload.expected_checkout_date < payload.joining_date:
        raise HTTPException(
            status_code=400,
            detail="Expected checkout date cannot be earlier than the joining date.",
        )

    room = None
    bed = None
    if payload.bed_id is not None or payload.room_id is not None:
        if payload.room_id is None or payload.bed_id is None:
            raise HTTPException(status_code=400, detail="Please select both a room and a bed for allocation.")
        room = db.query(Room).filter(Room.id == payload.room_id).first()
        if not room:
            raise HTTPException(status_code=404, detail="Selected room not found.")
        bed = db.query(Bed).filter(Bed.id == payload.bed_id, Bed.room_id == room.id).first()
        if not bed:
            raise HTTPException(status_code=404, detail="Selected bed does not belong to the chosen room.")
        if bed.is_occupied:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Bed {bed.bed_number} in Room {room.room_number} is already occupied.",
            )

    rent = payload.monthly_rent if payload.monthly_rent is not None else (room.monthly_rent if room else Decimal("0.00"))
    customer = Customer(
        customer_code=_next_customer_code(db),
        full_name=payload.full_name,
        mobile=payload.mobile,
        email=payload.email.strip() if payload.email else None,
        emergency_contact_name=payload.emergency_contact_name.strip() if payload.emergency_contact_name else None,
        emergency_contact_number=payload.emergency_contact_number,
        address=payload.address,
        id_proof_type=payload.id_proof_type.strip() if payload.id_proof_type else None,
        id_proof_number=payload.id_proof_number.strip() if payload.id_proof_number else None,
        joining_date=payload.joining_date,
        expected_checkout_date=payload.expected_checkout_date,
        room_id=room.id if room else None,
        bed_id=bed.id if bed else None,
        monthly_rent=Decimal(str(rent)),
        security_deposit=payload.security_deposit,
        rent_due_day=payload.rent_due_day,
        status="active",
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(customer)
    db.flush()

    if bed:
        bed.is_occupied = True
        bed.current_customer_id = customer.id
        db.add(
            StayHistory(
                customer_id=customer.id,
                room_id=room.id,
                bed_id=bed.id,
                room_number_snapshot=room.room_number,
                bed_number_snapshot=bed.bed_number,
                event_type="joined",
                event_date=payload.joining_date,
                expected_checkout_date=payload.expected_checkout_date,
                monthly_rent_snapshot=customer.monthly_rent,
                notes="Initial registration & bed allocation",
            )
        )
    else:
        db.add(
            StayHistory(
                customer_id=customer.id,
                room_id=None,
                bed_id=None,
                room_number_snapshot="Unassigned",
                bed_number_snapshot="-",
                event_type="joined",
                event_date=payload.joining_date,
                expected_checkout_date=payload.expected_checkout_date,
                monthly_rent_snapshot=customer.monthly_rent,
                notes="Initial registration (bed pending)",
            )
        )

    # Optionally generate initial monthly rent invoice (always PENDING until confirmed payment)
    if payload.generate_initial_rent and customer.monthly_rent > 0:
        bmonth = payload.joining_date.strftime("%Y-%m")
        due_dt = _due_date_for_month(payload.joining_date.year, payload.joining_date.month, payload.rent_due_day)
        if due_dt < payload.joining_date:
            due_dt = payload.joining_date
        initial_status = "overdue" if due_dt < date.today() else "pending"
        db.add(
            Payment(
                customer_id=customer.id,
                billing_month=bmonth,
                payment_type="rent",
                amount_due=customer.monthly_rent,
                amount_paid=Decimal("0.00"),
                due_date=due_dt,
                status=initial_status,
                is_confirmed=False,
                notes="Auto-generated initial monthly rent invoice",
            )
        )

    db.commit()
    notify_new_customer(db, customer, f"Room {room.room_number} ({bed.bed_number})" if (room and bed) else None)

    loaded = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed), joinedload(Customer.payments))
        .filter(Customer.id == customer.id)
        .first()
    )
    return serialize_customer(loaded)


@router.put("/{customer_id}", response_model=CustomerOut)
def update_customer(
    customer_id: int,
    payload: CustomerUpdate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")

    if payload.mobile and payload.mobile != c.mobile:
        dup = db.query(Customer).filter(Customer.mobile == payload.mobile, Customer.id != customer_id).first()
        if dup:
            raise HTTPException(status_code=409, detail=f"Mobile number {payload.mobile} is already registered to {dup.full_name}.")
        c.mobile = payload.mobile

    for field in [
        "full_name", "email", "emergency_contact_name", "emergency_contact_number",
        "address", "id_proof_type", "id_proof_number", "joining_date",
        "expected_checkout_date", "monthly_rent", "security_deposit", "rent_due_day", "notes",
    ]:
        val = getattr(payload, field)
        if val is not None:
            setattr(c, field, val.strip() if isinstance(val, str) else val)

    if c.expected_checkout_date and c.expected_checkout_date < c.joining_date:
        raise HTTPException(status_code=400, detail="Expected checkout date cannot precede joining date.")

    # Handle room/bed change if provided
    if payload.bed_id is not None and payload.bed_id != c.bed_id:
        if c.status != "active":
            raise HTTPException(status_code=400, detail="Cannot allocate a bed to a former customer.")
        target_bed = db.query(Bed).filter(Bed.id == payload.bed_id).first()
        if not target_bed:
            raise HTTPException(status_code=404, detail="Selected bed not found.")
        if target_bed.is_occupied and target_bed.current_customer_id != c.id:
            raise HTTPException(status_code=409, detail=f"Bed {target_bed.bed_number} is already occupied.")
        target_room = db.query(Room).filter(Room.id == target_bed.room_id).first()

        if c.bed_id:
            old_bed = db.query(Bed).filter(Bed.id == c.bed_id).first()
            if old_bed:
                old_bed.is_occupied = False
                old_bed.current_customer_id = None

        c.room_id = target_room.id
        c.bed_id = target_bed.id
        target_bed.is_occupied = True
        target_bed.current_customer_id = c.id

        db.add(
            StayHistory(
                customer_id=c.id,
                room_id=target_room.id,
                bed_id=target_bed.id,
                room_number_snapshot=target_room.room_number,
                bed_number_snapshot=target_bed.bed_number,
                event_type="room_transfer",
                event_date=date.today(),
                expected_checkout_date=c.expected_checkout_date,
                monthly_rent_snapshot=c.monthly_rent,
                notes="Updated via customer edit",
            )
        )

    db.commit()
    loaded = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed), joinedload(Customer.payments))
        .filter(Customer.id == c.id)
        .first()
    )
    return serialize_customer(loaded)


@router.post("/{customer_id}/checkout", response_model=CustomerOut)
def checkout_customer(
    customer_id: int,
    payload: CheckoutRequest,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).options(joinedload(Customer.room), joinedload(Customer.bed)).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")
    if c.status == "former":
        raise HTTPException(status_code=400, detail="Customer is already checked out.")
    if payload.actual_checkout_date < c.joining_date:
        raise HTTPException(status_code=400, detail="Checkout date cannot be earlier than joining date.")

    room_label = c.room.room_number if c.room else "Unassigned"
    bed_label = c.bed.bed_number if c.bed else "-"

    if c.bed_id:
        bed = db.query(Bed).filter(Bed.id == c.bed_id).first()
        if bed:
            bed.is_occupied = False
            bed.current_customer_id = None

    c.status = "former"
    c.actual_checkout_date = payload.actual_checkout_date
    c.room_id = None
    c.bed_id = None

    db.add(
        StayHistory(
            customer_id=c.id,
            room_id=None,
            bed_id=None,
            room_number_snapshot=room_label,
            bed_number_snapshot=bed_label,
            event_type="checked_out",
            event_date=payload.actual_checkout_date,
            monthly_rent_snapshot=c.monthly_rent,
            notes=payload.notes or "Customer checked out",
        )
    )
    db.commit()
    loaded = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed), joinedload(Customer.payments))
        .filter(Customer.id == c.id)
        .first()
    )
    return serialize_customer(loaded)


@router.post("/{customer_id}/rejoin", response_model=CustomerOut)
def rejoin_customer(
    customer_id: int,
    payload: RejoinRequest,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")
    if c.status == "active":
        raise HTTPException(status_code=400, detail="Customer is already active.")

    room = db.query(Room).filter(Room.id == payload.room_id).first()
    bed = db.query(Bed).filter(Bed.id == payload.bed_id, Bed.room_id == payload.room_id).first()
    if not room or not bed:
        raise HTTPException(status_code=404, detail="Selected room or bed not found.")
    if bed.is_occupied:
        raise HTTPException(status_code=409, detail=f"Bed {bed.bed_number} in Room {room.room_number} is already occupied.")

    c.status = "active"
    c.joining_date = payload.joining_date
    c.expected_checkout_date = payload.expected_checkout_date
    c.actual_checkout_date = None
    c.room_id = room.id
    c.bed_id = bed.id
    c.monthly_rent = payload.monthly_rent if payload.monthly_rent is not None else room.monthly_rent
    if payload.security_deposit is not None:
        c.security_deposit = payload.security_deposit

    bed.is_occupied = True
    bed.current_customer_id = c.id

    db.add(
        StayHistory(
            customer_id=c.id,
            room_id=room.id,
            bed_id=bed.id,
            room_number_snapshot=room.room_number,
            bed_number_snapshot=bed.bed_number,
            event_type="rejoined",
            event_date=payload.joining_date,
            expected_checkout_date=payload.expected_checkout_date,
            monthly_rent_snapshot=c.monthly_rent,
            notes=payload.notes or "Former customer rejoined",
        )
    )
    db.commit()
    loaded = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed), joinedload(Customer.payments))
        .filter(Customer.id == c.id)
        .first()
    )
    return serialize_customer(loaded)


@router.delete("/{customer_id}")
def delete_customer(
    customer_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")
    if c.bed_id:
        bed = db.query(Bed).filter(Bed.id == c.bed_id).first()
        if bed:
            bed.is_occupied = False
            bed.current_customer_id = None
    # Remove stored photo if present
    if c.photo_filename:
        p = settings.upload_path / "photos" / c.photo_filename
        if p.exists():
            p.unlink(missing_ok=True)
    name = c.full_name
    db.delete(c)
    db.commit()
    return {"message": f"Customer {name} deleted and bed released."}


@router.post("/{customer_id}/photo", response_model=CustomerOut)
async def upload_customer_photo(
    customer_id: int,
    file: UploadFile = File(...),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found.")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail="Only JPG, JPEG, PNG, or WEBP photos are allowed.")
    data = await file.read()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status_code=400, detail=f"File exceeds {settings.MAX_UPLOAD_SIZE_MB}MB limit.")

    if c.photo_filename:
        old_path = settings.upload_path / "photos" / c.photo_filename
        old_path.unlink(missing_ok=True)

    filename = f"cust_{c.id}_{uuid.uuid4().hex[:10]}{ext}"
    dest = settings.upload_path / "photos" / filename
    dest.write_bytes(data)
    c.photo_filename = filename
    db.commit()

    loaded = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed), joinedload(Customer.payments))
        .filter(Customer.id == c.id)
        .first()
    )
    return serialize_customer(loaded)


@router.get("/{customer_id}/photo")
def get_customer_photo(
    customer_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    c = db.query(Customer).filter(Customer.id == customer_id).first()
    if not c or not c.photo_filename:
        raise HTTPException(status_code=404, detail="Photo not found.")
    path = settings.upload_path / "photos" / c.photo_filename
    if not path.exists():
        raise HTTPException(status_code=404, detail="Photo file missing.")
    return FileResponse(path)
