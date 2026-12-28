from calendar import monthrange
from datetime import date, datetime
from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Admin, Customer, Notification, Payment, PaymentTransaction
from app.schemas import (
    GenerateMonthlyDuesRequest,
    PaymentCreate,
    PaymentOut,
    PaymentTransactionOut,
    RecordConfirmedPaymentRequest,
)
from app.security import get_current_admin
from app.services.exports import build_receipt_pdf_bytes
from app.services.notifications import sync_overdue_statuses

router = APIRouter(prefix="/api/payments", tags=["Payments & Fees"])


def _next_receipt_number() -> str:
    return f"RCP-{date.today().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"


def serialize_payment(p: Payment) -> PaymentOut:
    today = date.today()
    due = Decimal(str(p.amount_due or 0))
    paid = Decimal(str(p.amount_paid or 0))
    bal = max(Decimal("0.00"), due - paid)
    is_overdue = p.status == "overdue" or (bal > 0 and p.due_date < today)
    return PaymentOut(
        id=p.id,
        receipt_number=p.receipt_number,
        customer_id=p.customer_id,
        customer_code=p.customer.customer_code,
        customer_name=p.customer.full_name,
        customer_mobile=p.customer.mobile,
        room_number=p.customer.room.room_number if p.customer.room else None,
        bed_number=p.customer.bed.bed_number if p.customer.bed else None,
        billing_month=p.billing_month,
        payment_type=p.payment_type,
        amount_due=float(due),
        amount_paid=float(paid),
        pending_balance=float(bal),
        due_date=p.due_date,
        payment_date=p.payment_date,
        payment_method=p.payment_method,
        transaction_reference=p.transaction_reference,
        status=p.status,
        is_confirmed=p.is_confirmed,
        is_overdue=is_overdue,
        reminder_sent_at=p.reminder_sent_at,
        notes=p.notes,
        transactions=[
            PaymentTransactionOut(
                id=t.id,
                receipt_number=t.receipt_number,
                amount=float(t.amount or 0),
                payment_date=t.payment_date,
                payment_method=t.payment_method,
                transaction_reference=t.transaction_reference,
                notes=t.notes,
                created_at=t.created_at,
            )
            for t in p.transactions
        ],
        created_at=p.created_at,
    )


@router.get("", response_model=list[PaymentOut])
def list_payments(
    billing_month: str | None = Query(None),
    status_filter: str | None = Query(None, alias="status"),
    customer_id: int | None = Query(None),
    search: str | None = Query(None),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sync_overdue_statuses(db)
    q = db.query(Payment).options(
        joinedload(Payment.customer).joinedload(Customer.room),
        joinedload(Payment.customer).joinedload(Customer.bed),
        joinedload(Payment.transactions),
    )
    if billing_month:
        q = q.filter(Payment.billing_month == billing_month)
    if status_filter and status_filter != "all":
        q = q.filter(Payment.status == status_filter)
    if customer_id:
        q = q.filter(Payment.customer_id == customer_id)

    rows = q.order_by(Payment.billing_month.desc(), Payment.due_date.asc(), Payment.id.desc()).all()
    if search:
        s = search.strip().lower()
        rows = [
            p for p in rows
            if s in p.customer.full_name.lower()
            or s in p.customer.mobile.lower()
            or s in p.customer.customer_code.lower()
            or (p.receipt_number and s in p.receipt_number.lower())
            or (p.customer.room and s in p.customer.room.room_number.lower())
        ]
    return [serialize_payment(p) for p in rows]


@router.get("/summary")
def monthly_summary(
    billing_month: str = Query(default_factory=lambda: date.today().strftime("%Y-%m")),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sync_overdue_statuses(db)
    rows = db.query(Payment).filter(Payment.billing_month == billing_month).all()
    total_due = sum((Decimal(str(p.amount_due or 0)) for p in rows), Decimal("0.00"))
    total_paid = sum((Decimal(str(p.amount_paid or 0)) for p in rows), Decimal("0.00"))
    pending = max(Decimal("0.00"), total_due - total_paid)
    overdue_amt = sum(
        (max(Decimal("0.00"), Decimal(str(p.amount_due or 0)) - Decimal(str(p.amount_paid or 0))) for p in rows if p.status == "overdue"),
        Decimal("0.00"),
    )
    return {
        "billing_month": billing_month,
        "total_invoices": len(rows),
        "total_due": float(total_due),
        "total_collected": float(total_paid),
        "total_pending": float(pending),
        "total_overdue": float(overdue_amt),
        "paid_count": sum(1 for p in rows if p.status == "paid"),
        "partial_count": sum(1 for p in rows if p.status == "partial"),
        "pending_count": sum(1 for p in rows if p.status == "pending"),
        "overdue_count": sum(1 for p in rows if p.status == "overdue"),
    }


@router.post("/generate-monthly", status_code=status.HTTP_201_CREATED)
def generate_monthly_dues(
    payload: GenerateMonthlyDuesRequest,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Create unpaid monthly rent invoices for all active customers without one for that month."""
    yr, mo = map(int, payload.billing_month.split("-"))
    last_day = monthrange(yr, mo)[1]
    active_customers = db.query(Customer).filter(Customer.status == "active").all()
    created = 0
    skipped = 0
    today = date.today()

    for c in active_customers:
        if Decimal(str(c.monthly_rent or 0)) <= 0:
            skipped += 1
            continue
        exists = (
            db.query(Payment)
            .filter(
                Payment.customer_id == c.id,
                Payment.billing_month == payload.billing_month,
                Payment.payment_type == "rent",
            )
            .first()
        )
        if exists:
            skipped += 1
            continue
        due_dt = date(yr, mo, min(c.rent_due_day or 5, last_day))
        db.add(
            Payment(
                customer_id=c.id,
                billing_month=payload.billing_month,
                payment_type="rent",
                amount_due=c.monthly_rent,
                amount_paid=Decimal("0.00"),
                due_date=due_dt,
                status="overdue" if due_dt < today else "pending",
                is_confirmed=False,
                notes=f"Monthly rent due for {payload.billing_month}",
            )
        )
        created += 1

    db.commit()
    return {
        "billing_month": payload.billing_month,
        "created": created,
        "skipped": skipped,
        "message": f"Generated {created} rent invoice(s) for {payload.billing_month}.",
    }


@router.post("", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
def create_invoice(
    payload: PaymentCreate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Create a fee invoice (always starts as unpaid/pending — never marked paid without confirmed payment)."""
    customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found.")
    dup = (
        db.query(Payment)
        .filter(
            Payment.customer_id == payload.customer_id,
            Payment.billing_month == payload.billing_month,
            Payment.payment_type == payload.payment_type,
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A {payload.payment_type} invoice for {payload.billing_month} already exists for {customer.full_name}.",
        )
    p = Payment(
        customer_id=customer.id,
        billing_month=payload.billing_month,
        payment_type=payload.payment_type,
        amount_due=payload.amount_due,
        amount_paid=Decimal("0.00"),
        due_date=payload.due_date,
        status="overdue" if payload.due_date < date.today() else "pending",
        is_confirmed=False,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(p)
    db.commit()
    loaded = (
        db.query(Payment)
        .options(
            joinedload(Payment.customer).joinedload(Customer.room),
            joinedload(Payment.customer).joinedload(Customer.bed),
            joinedload(Payment.transactions),
        )
        .filter(Payment.id == p.id)
        .first()
    )
    return serialize_payment(loaded)


@router.post("/{payment_id}/record", response_model=PaymentOut)
def record_confirmed_payment(
    payment_id: int,
    payload: RecordConfirmedPaymentRequest,
    admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Record a confirmed payment transaction (full or partial). Only this endpoint marks fees as paid."""
    p = (
        db.query(Payment)
        .options(
            joinedload(Payment.customer).joinedload(Customer.room),
            joinedload(Payment.customer).joinedload(Customer.bed),
            joinedload(Payment.transactions),
        )
        .filter(Payment.id == payment_id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Payment invoice not found.")

    due = Decimal(str(p.amount_due or 0))
    already_paid = Decimal(str(p.amount_paid or 0))
    remaining = max(Decimal("0.00"), due - already_paid)
    if remaining <= 0:
        raise HTTPException(status_code=400, detail="This invoice is already fully paid.")
    if payload.amount > remaining:
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount ({payload.amount}) exceeds pending balance ({remaining}).",
        )
    if payload.payment_method in ("UPI", "Bank Transfer") and not (payload.transaction_reference or "").strip():
        raise HTTPException(
            status_code=400,
            detail=f"Please enter a transaction reference for {payload.payment_method} payments to confirm receipt.",
        )

    tx_receipt = _next_receipt_number()
    tx = PaymentTransaction(
        payment_id=p.id,
        receipt_number=tx_receipt,
        amount=payload.amount,
        payment_date=payload.payment_date,
        payment_method=payload.payment_method,
        transaction_reference=(payload.transaction_reference or "").strip() or None,
        notes=(payload.notes or "").strip() or None,
        recorded_by_admin_id=admin.id,
    )
    db.add(tx)

    p.amount_paid = (already_paid + payload.amount).quantize(Decimal("0.01"))
    p.payment_date = payload.payment_date
    p.payment_method = payload.payment_method
    p.transaction_reference = (payload.transaction_reference or "").strip() or p.transaction_reference
    p.is_confirmed = True
    p.receipt_number = p.receipt_number or tx_receipt
    if p.amount_paid >= due:
        p.status = "paid"
    elif p.due_date < date.today():
        p.status = "overdue"
    else:
        p.status = "partial"

    db.commit()
    db.refresh(p)
    loaded = (
        db.query(Payment)
        .options(
            joinedload(Payment.customer).joinedload(Customer.room),
            joinedload(Payment.customer).joinedload(Customer.bed),
            joinedload(Payment.transactions),
        )
        .filter(Payment.id == p.id)
        .first()
    )
    return serialize_payment(loaded)


@router.post("/{payment_id}/reminder")
def send_payment_reminder(
    payment_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    p = db.query(Payment).options(joinedload(Payment.customer)).filter(Payment.id == payment_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment invoice not found.")
    if p.status == "paid":
        raise HTTPException(status_code=400, detail="Cannot send reminder for a fully paid invoice.")
    pending = float(max(Decimal("0"), Decimal(str(p.amount_due)) - Decimal(str(p.amount_paid))))
    p.reminder_sent_at = datetime.utcnow()
    db.add(
        Notification(
            type="fee_overdue" if p.status == "overdue" else "fee_due",
            severity="warning" if p.status != "overdue" else "danger",
            title=f"Payment Reminder Sent: {p.customer.full_name}",
            message=f"Reminder logged for {p.customer.full_name} ({p.customer.mobile}) — {p.billing_month} pending balance: {pending:,.2f}.",
            dedupe_key=f"reminder:{p.id}:{datetime.utcnow().strftime('%Y%m%d%H%M%S')}",
            related_entity_type="payment",
            related_entity_id=p.id,
        )
    )
    db.commit()
    return {
        "message": f"Payment reminder recorded for {p.customer.full_name} ({p.customer.mobile}).",
        "reminder_sent_at": p.reminder_sent_at.isoformat(),
    }


@router.get("/{payment_id}/receipt")
def download_receipt_pdf(
    payment_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    p = (
        db.query(Payment)
        .options(
            joinedload(Payment.customer).joinedload(Customer.room),
            joinedload(Payment.customer).joinedload(Customer.bed),
            joinedload(Payment.transactions),
        )
        .filter(Payment.id == payment_id)
        .first()
    )
    if not p:
        raise HTTPException(status_code=404, detail="Payment invoice not found.")
    data = serialize_payment(p).model_dump()
    pdf_bytes = build_receipt_pdf_bytes(data)
    filename = f"receipt_{p.receipt_number or p.id}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/{payment_id}")
def delete_payment(
    payment_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    p = db.query(Payment).filter(Payment.id == payment_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment invoice not found.")
    if p.is_confirmed and Decimal(str(p.amount_paid or 0)) > 0:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete an invoice with confirmed payment transactions.",
        )
    db.delete(p)
    db.commit()
    return {"message": "Unpaid invoice deleted."}
