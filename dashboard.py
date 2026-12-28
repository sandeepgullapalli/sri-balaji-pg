from datetime import date, timedelta
from decimal import Decimal
from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import Admin, Bed, Customer, Notification, Payment, Room, StayHistory, VaccinationRecord
from app.security import get_current_admin
from app.services.notifications import generate_system_notifications, sync_overdue_statuses

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])
settings = get_settings()


def _last_n_months(n: int = 6) -> list[str]:
    today = date.today()
    months = []
    for i in range(n - 1, -1, -1):
        y, m = today.year, today.month - i
        while m <= 0:
            m += 12
            y -= 1
        months.append(f"{y:04d}-{m:02d}")
    return months


def _month_label(ym: str) -> str:
    y, m = map(int, ym.split("-"))
    return date(y, m, 1).strftime("%b %y")


@router.get("")
def get_dashboard(
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    sync_overdue_statuses(db)
    generate_system_notifications(db)

    today = date.today()
    current_month = today.strftime("%Y-%m")
    thirty_days_ago = today - timedelta(days=30)
    two_weeks_ahead = today + timedelta(days=14)

    total_customers = db.query(Customer).filter(Customer.status == "active").count()
    former_customers = db.query(Customer).filter(Customer.status == "former").count()
    total_rooms = db.query(Room).filter(Room.is_active == True).count()
    total_beds = db.query(Bed).join(Room, Bed.room_id == Room.id).filter(Room.is_active == True).count()
    occupied_beds = (
        db.query(Bed)
        .join(Room, Bed.room_id == Room.id)
        .filter(Room.is_active == True, Bed.is_occupied == True)
        .count()
    )
    available_beds = max(0, total_beds - occupied_beds)
    occupancy_rate = round((occupied_beds / total_beds) * 100, 1) if total_beds > 0 else 0.0

    # Monthly fee collection (current month)
    cur_payments = db.query(Payment).filter(Payment.billing_month == current_month).all()
    monthly_fee_collection = float(
        sum((Decimal(str(p.amount_paid or 0)) for p in cur_payments), Decimal("0.00"))
    )
    monthly_fee_target = float(
        sum((Decimal(str(p.amount_due or 0)) for p in cur_payments), Decimal("0.00"))
    )

    # All-time pending balance (unpaid + partial + overdue)
    all_open = db.query(Payment).filter(Payment.status.in_(["pending", "partial", "overdue"])).all()
    pending_payments = float(
        sum(
            (max(Decimal("0.00"), Decimal(str(p.amount_due or 0)) - Decimal(str(p.amount_paid or 0))) for p in all_open),
            Decimal("0.00"),
        )
    )
    overdue_count = sum(1 for p in all_open if p.status == "overdue")

    # New registrations (last 30 days)
    new_registrations_count = (
        db.query(Customer)
        .filter(Customer.joining_date >= thirty_days_ago)
        .count()
    )
    recent_registrations = (
        db.query(Customer)
        .options(joinedload(Customer.room), joinedload(Customer.bed))
        .order_by(Customer.joining_date.desc(), Customer.id.desc())
        .limit(6)
        .all()
    )

    # Upcoming fee due dates (next 14 days + overdue)
    upcoming_dues = (
        db.query(Payment)
        .options(joinedload(Payment.customer).joinedload(Customer.room))
        .filter(
            Payment.status.in_(["pending", "partial", "overdue"]),
            Payment.due_date <= two_weeks_ahead,
        )
        .order_by(Payment.due_date.asc())
        .limit(8)
        .all()
    )

    # Monthly revenue / paid / unpaid chart (last 6 months)
    months = _last_n_months(6)
    chart_rows = []
    for ym in months:
        mp = db.query(Payment).filter(Payment.billing_month == ym).all()
        due_sum = sum((Decimal(str(p.amount_due or 0)) for p in mp), Decimal("0.00"))
        paid_sum = sum((Decimal(str(p.amount_paid or 0)) for p in mp), Decimal("0.00"))
        unpaid_sum = max(Decimal("0.00"), due_sum - paid_sum)
        chart_rows.append({
            "month": ym,
            "label": _month_label(ym),
            "revenue": float(due_sum),
            "paid": float(paid_sum),
            "unpaid": float(unpaid_sum),
        })

    # Payment status distribution (current month or all open)
    paid_count = db.query(Payment).filter(Payment.billing_month == current_month, Payment.status == "paid").count()
    partial_count = db.query(Payment).filter(Payment.billing_month == current_month, Payment.status == "partial").count()
    pending_count = db.query(Payment).filter(Payment.billing_month == current_month, Payment.status == "pending").count()
    cur_overdue_count = db.query(Payment).filter(Payment.billing_month == current_month, Payment.status == "overdue").count()

    # Room occupancy breakdown
    rooms = db.query(Room).options(joinedload(Room.beds)).filter(Room.is_active == True).all()
    room_status_counts = {"available": 0, "partial": 0, "full": 0}
    for r in rooms:
        occ = sum(1 for b in r.beds if b.is_occupied)
        if occ == 0:
            room_status_counts["available"] += 1
        elif occ >= len(r.beds):
            room_status_counts["full"] += 1
        else:
            room_status_counts["partial"] += 1

    # Demo flag
    has_demo_data = (
        db.query(Customer).filter(Customer.is_demo == True).count() > 0
        or db.query(Room).filter(Room.is_demo == True).count() > 0
    )

    # Live database connectivity & table record counts
    db.execute(text("SELECT 1"))
    db_status = {
        "connected": True,
        "dialect": settings.db_dialect,
        "tables": {
            "admins": db.query(Admin).count(),
            "rooms": db.query(Room).count(),
            "beds": db.query(Bed).count(),
            "customers": db.query(Customer).count(),
            "payments": db.query(Payment).count(),
            "vaccinations": db.query(VaccinationRecord).count(),
            "notifications": db.query(Notification).count(),
            "stay_history": db.query(StayHistory).count(),
        },
    }

    return {
        "currency_symbol": settings.CURRENCY_SYMBOL,
        "pg_name": settings.PG_NAME,
        "current_month": current_month,
        "has_demo_data": has_demo_data,
        "is_empty": (total_rooms == 0 and total_customers == 0),
        "db_status": db_status,
        "stats": {
            "total_customers": total_customers,
            "former_customers": former_customers,
            "total_rooms": total_rooms,
            "total_beds": total_beds,
            "occupied_beds": occupied_beds,
            "available_beds": available_beds,
            "occupancy_rate": occupancy_rate,
            "monthly_fee_collection": monthly_fee_collection,
            "monthly_fee_target": monthly_fee_target,
            "pending_payments": pending_payments,
            "overdue_count": overdue_count,
            "new_registrations": new_registrations_count,
            "upcoming_dues_count": len(upcoming_dues),
        },
        "monthly_chart": chart_rows,
        "fee_distribution": [
            {"name": "Paid", "value": paid_count, "color": "#10b981"},
            {"name": "Partial", "value": partial_count, "color": "#f59e0b"},
            {"name": "Pending", "value": pending_count, "color": "#6366f1"},
            {"name": "Overdue", "value": cur_overdue_count, "color": "#ef4444"},
        ],
        "room_status": room_status_counts,
        "recent_registrations": [
            {
                "id": c.id,
                "customer_code": c.customer_code,
                "full_name": c.full_name,
                "mobile": c.mobile,
                "joining_date": c.joining_date.isoformat(),
                "room_number": c.room.room_number if c.room else None,
                "bed_number": c.bed.bed_number if c.bed else None,
                "status": c.status,
                "monthly_rent": float(c.monthly_rent or 0),
            }
            for c in recent_registrations
        ],
        "upcoming_dues": [
            {
                "id": p.id,
                "customer_id": p.customer_id,
                "customer_name": p.customer.full_name,
                "room_number": p.customer.room.room_number if p.customer.room else None,
                "billing_month": p.billing_month,
                "due_date": p.due_date.isoformat(),
                "pending_balance": float(
                    max(Decimal("0.00"), Decimal(str(p.amount_due or 0)) - Decimal(str(p.amount_paid or 0)))
                ),
                "status": p.status,
            }
            for p in upcoming_dues
        ],
    }
