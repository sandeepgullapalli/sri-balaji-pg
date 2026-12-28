from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy.orm import Session
from app.models import Customer, Notification, Payment, VaccinationRecord
from app.config import get_settings

settings = get_settings()


def _upsert_notification(
    db: Session,
    *,
    dedupe_key: str,
    notif_type: str,
    severity: str,
    title: str,
    message: str,
    related_entity_type: str | None = None,
    related_entity_id: int | None = None,
) -> bool:
    existing = db.query(Notification).filter(Notification.dedupe_key == dedupe_key).first()
    if existing:
        return False
    db.add(
        Notification(
            type=notif_type,
            severity=severity,
            title=title,
            message=message,
            dedupe_key=dedupe_key,
            related_entity_type=related_entity_type,
            related_entity_id=related_entity_id,
        )
    )
    return True


def sync_overdue_statuses(db: Session) -> int:
    """Automatically mark unpaid/partial payments past due_date as overdue."""
    today = date.today()
    updated = 0
    rows = db.query(Payment).filter(Payment.status.in_(["pending", "partial", "overdue"])).all()
    for p in rows:
        due = Decimal(str(p.amount_due or 0))
        paid = Decimal(str(p.amount_paid or 0))
        if paid >= due and due > 0 and p.is_confirmed:
            if p.status != "paid":
                p.status = "paid"
                updated += 1
        elif p.due_date < today:
            if p.status != "overdue":
                p.status = "overdue"
                updated += 1
        elif paid > 0:
            if p.status != "partial":
                p.status = "partial"
                updated += 1
        else:
            if p.status != "pending":
                p.status = "pending"
                updated += 1
    if updated:
        db.commit()
    return updated


def generate_system_notifications(db: Session) -> int:
    """Scan payments, upcoming checkouts, and vaccination doses to create deduplicated alerts."""
    sync_overdue_statuses(db)
    today = date.today()
    week_ahead = today + timedelta(days=7)
    two_weeks_ahead = today + timedelta(days=14)
    created = 0
    sym = settings.CURRENCY_SYMBOL

    # 1. Overdue payments
    overdue_payments = (
        db.query(Payment)
        .join(Customer, Payment.customer_id == Customer.id)
        .filter(Payment.status == "overdue")
        .all()
    )
    for p in overdue_payments:
        pending = float(Decimal(str(p.amount_due)) - Decimal(str(p.amount_paid)))
        if pending <= 0:
            continue
        days_late = (today - p.due_date).days
        if _upsert_notification(
            db,
            dedupe_key=f"fee_overdue:{p.id}:{today.isoformat()}",
            notif_type="fee_overdue",
            severity="danger",
            title=f"Overdue Fee: {p.customer.full_name}",
            message=(
                f"{p.customer.full_name} ({p.billing_month} {p.payment_type}) has {sym}{pending:,.2f} "
                f"pending — {days_late} day(s) past due date ({p.due_date.isoformat()})."
            ),
            related_entity_type="payment",
            related_entity_id=p.id,
        ):
            created += 1

    # 2. Upcoming fee due dates (within next 7 days)
    upcoming_payments = (
        db.query(Payment)
        .join(Customer, Payment.customer_id == Customer.id)
        .filter(
            Payment.status.in_(["pending", "partial"]),
            Payment.due_date >= today,
            Payment.due_date <= week_ahead,
        )
        .all()
    )
    for p in upcoming_payments:
        pending = float(Decimal(str(p.amount_due)) - Decimal(str(p.amount_paid)))
        if pending <= 0:
            continue
        if _upsert_notification(
            db,
            dedupe_key=f"fee_due:{p.id}:{p.due_date.isoformat()}",
            notif_type="fee_due",
            severity="warning",
            title=f"Fee Due Soon: {p.customer.full_name}",
            message=(
                f"{sym}{pending:,.2f} due on {p.due_date.isoformat()} for "
                f"{p.customer.full_name} ({p.billing_month} {p.payment_type})."
            ),
            related_entity_type="payment",
            related_entity_id=p.id,
        ):
            created += 1

    # 3. Upcoming checkouts (within 14 days)
    checkouts = (
        db.query(Customer)
        .filter(
            Customer.status == "active",
            Customer.expected_checkout_date.isnot(None),
            Customer.expected_checkout_date >= today,
            Customer.expected_checkout_date <= two_weeks_ahead,
        )
        .all()
    )
    for c in checkouts:
        if _upsert_notification(
            db,
            dedupe_key=f"upcoming_checkout:{c.id}:{c.expected_checkout_date.isoformat()}",
            notif_type="upcoming_checkout",
            severity="warning",
            title=f"Upcoming Checkout: {c.full_name}",
            message=(
                f"{c.full_name} ({c.customer_code}) is expected to check out on "
                f"{c.expected_checkout_date.isoformat()}."
            ),
            related_entity_type="customer",
            related_entity_id=c.id,
        ):
            created += 1

    # 4. Upcoming vaccine doses (within 14 days or overdue)
    vax_records = (
        db.query(VaccinationRecord)
        .join(Customer, VaccinationRecord.customer_id == Customer.id)
        .filter(
            Customer.status == "active",
            VaccinationRecord.next_dose_date.isnot(None),
            VaccinationRecord.next_dose_date <= two_weeks_ahead,
            VaccinationRecord.status.in_(["partially_vaccinated", "booster_due"]),
        )
        .all()
    )
    for v in vax_records:
        overdue = v.next_dose_date < today
        if _upsert_notification(
            db,
            dedupe_key=f"vaccine_due:{v.id}:{v.next_dose_date.isoformat()}",
            notif_type="vaccine_due",
            severity="danger" if overdue else "info",
            title=f"Vaccine Dose {'Overdue' if overdue else 'Due'}: {v.customer.full_name}",
            message=(
                f"{v.customer.full_name} — {v.vaccine_name} next dose date is "
                f"{v.next_dose_date.isoformat()}."
            ),
            related_entity_type="vaccination",
            related_entity_id=v.id,
        ):
            created += 1

    if created:
        db.commit()
    return created


def notify_new_customer(db: Session, customer: Customer, room_label: str | None = None) -> None:
    room_txt = f" in {room_label}" if room_label else ""
    _upsert_notification(
        db,
        dedupe_key=f"new_customer:{customer.id}",
        notif_type="new_customer",
        severity="success",
        title=f"New Customer Registered: {customer.full_name}",
        message=(
            f"{customer.full_name} ({customer.customer_code}) joined on "
            f"{customer.joining_date.isoformat()}{room_txt}."
        ),
        related_entity_type="customer",
        related_entity_id=customer.id,
    )
    db.commit()
