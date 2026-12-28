from datetime import date
from decimal import Decimal
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import Admin, Customer, Payment, Room, StayHistory
from app.security import get_current_admin
from app.services.exports import build_csv_bytes, build_excel_bytes, build_report_pdf_bytes
from app.services.notifications import sync_overdue_statuses

router = APIRouter(prefix="/api/reports", tags=["Reports"])
settings = get_settings()

REPORT_TYPES = {
    "active_customers": "Total Active Customers",
    "vacant_rooms": "Vacant Rooms & Beds",
    "monthly_collection": "Monthly Fee Collection",
    "pending_payments": "Pending & Overdue Payments",
    "joining_history": "Customer Joining History",
    "checkout_history": "Customer Checkout History",
}


def _build_report_data(
    report_type: str,
    db: Session,
    billing_month: str | None = None,
) -> tuple[str, list[str], list[list[Any]], list[tuple[str, str]]]:
    sync_overdue_statuses(db)
    sym = settings.CURRENCY_SYMBOL

    if report_type == "active_customers":
        customers = (
            db.query(Customer)
            .options(joinedload(Customer.room), joinedload(Customer.bed))
            .filter(Customer.status == "active")
            .order_by(Customer.full_name.asc())
            .all()
        )
        headers = ["Customer ID", "Name", "Mobile", "Room", "Bed", "Joining Date", "Monthly Rent", "Deposit"]
        rows = [
            [
                c.customer_code,
                c.full_name,
                c.mobile,
                c.room.room_number if c.room else "Unassigned",
                c.bed.bed_number if c.bed else "-",
                c.joining_date.isoformat(),
                float(c.monthly_rent or 0),
                float(c.security_deposit or 0),
            ]
            for c in customers
        ]
        total_rent = sum(float(c.monthly_rent or 0) for c in customers)
        summary = [("Active Customers", str(len(customers))), ("Total Monthly Rent", f"{sym}{total_rent:,.2f}")]
        return REPORT_TYPES[report_type], headers, rows, summary

    if report_type == "vacant_rooms":
        rooms = db.query(Room).options(joinedload(Room.beds)).filter(Room.is_active == True).order_by(Room.floor_number, Room.room_number).all()
        headers = ["Room No", "Floor", "Type", "Total Beds", "Occupied", "Available", "Vacant Beds", "Monthly Rent"]
        rows = []
        total_vacant = 0
        for r in rooms:
            vacant_list = [b.bed_number for b in sorted(r.beds, key=lambda x: x.bed_number) if not b.is_occupied]
            if not vacant_list:
                continue
            total_vacant += len(vacant_list)
            rows.append([
                r.room_number,
                r.floor_number,
                r.room_type,
                len(r.beds),
                len(r.beds) - len(vacant_list),
                len(vacant_list),
                ", ".join(vacant_list),
                float(r.monthly_rent or 0),
            ])
        summary = [("Rooms With Vacancy", str(len(rows))), ("Total Vacant Beds", str(total_vacant))]
        return REPORT_TYPES[report_type], headers, rows, summary

    if report_type == "monthly_collection":
        month = billing_month or date.today().strftime("%Y-%m")
        payments = (
            db.query(Payment)
            .options(joinedload(Payment.customer).joinedload(Customer.room))
            .filter(Payment.billing_month == month)
            .order_by(Payment.status.asc(), Payment.due_date.asc())
            .all()
        )
        headers = ["Receipt #", "Customer", "Room", "Type", "Amount Due", "Amount Paid", "Balance", "Method", "Status", "Payment Date"]
        rows = []
        due_sum = Decimal("0.00")
        paid_sum = Decimal("0.00")
        for p in payments:
            due = Decimal(str(p.amount_due or 0))
            paid = Decimal(str(p.amount_paid or 0))
            bal = max(Decimal("0.00"), due - paid)
            due_sum += due
            paid_sum += paid
            rows.append([
                p.receipt_number or "-",
                p.customer.full_name,
                p.customer.room.room_number if p.customer.room else "-",
                p.payment_type.title(),
                float(due),
                float(paid),
                float(bal),
                p.payment_method or "-",
                p.status.upper(),
                p.payment_date.isoformat() if p.payment_date else "-",
            ])
        summary = [
            ("Month", month),
            ("Total Due", f"{sym}{float(due_sum):,.2f}"),
            ("Collected", f"{sym}{float(paid_sum):,.2f}"),
            ("Pending", f"{sym}{float(max(Decimal('0'), due_sum - paid_sum)):,.2f}"),
        ]
        return f"{REPORT_TYPES[report_type]} ({month})", headers, rows, summary

    if report_type == "pending_payments":
        payments = (
            db.query(Payment)
            .options(joinedload(Payment.customer).joinedload(Customer.room))
            .filter(Payment.status.in_(["pending", "partial", "overdue"]))
            .order_by(Payment.due_date.asc())
            .all()
        )
        headers = ["Customer ID", "Name", "Mobile", "Room", "Month", "Due Date", "Amount Due", "Paid", "Pending", "Status"]
        rows = []
        total_pending = Decimal("0.00")
        for p in payments:
            due = Decimal(str(p.amount_due or 0))
            paid = Decimal(str(p.amount_paid or 0))
            bal = max(Decimal("0.00"), due - paid)
            total_pending += bal
            rows.append([
                p.customer.customer_code,
                p.customer.full_name,
                p.customer.mobile,
                p.customer.room.room_number if p.customer.room else "-",
                p.billing_month,
                p.due_date.isoformat(),
                float(due),
                float(paid),
                float(bal),
                p.status.upper(),
            ])
        summary = [("Open Invoices", str(len(rows))), ("Total Pending", f"{sym}{float(total_pending):,.2f}")]
        return REPORT_TYPES[report_type], headers, rows, summary

    if report_type == "joining_history":
        events = (
            db.query(StayHistory)
            .options(joinedload(StayHistory.customer))
            .filter(StayHistory.event_type.in_(["joined", "rejoined"]))
            .order_by(StayHistory.event_date.desc())
            .all()
        )
        headers = ["Date", "Event", "Customer ID", "Name", "Mobile", "Room", "Bed", "Monthly Rent", "Expected Checkout"]
        rows = [
            [
                e.event_date.isoformat(),
                e.event_type.replace("_", " ").title(),
                e.customer.customer_code,
                e.customer.full_name,
                e.customer.mobile,
                e.room_number_snapshot,
                e.bed_number_snapshot,
                float(e.monthly_rent_snapshot or 0),
                e.expected_checkout_date.isoformat() if e.expected_checkout_date else "-",
            ]
            for e in events
        ]
        summary = [("Total Joining Events", str(len(rows)))]
        return REPORT_TYPES[report_type], headers, rows, summary

    if report_type == "checkout_history":
        events = (
            db.query(StayHistory)
            .options(joinedload(StayHistory.customer))
            .filter(StayHistory.event_type == "checked_out")
            .order_by(StayHistory.event_date.desc())
            .all()
        )
        headers = ["Checkout Date", "Customer ID", "Name", "Mobile", "Last Room", "Last Bed", "Last Rent", "Notes"]
        rows = [
            [
                e.event_date.isoformat(),
                e.customer.customer_code,
                e.customer.full_name,
                e.customer.mobile,
                e.room_number_snapshot,
                e.bed_number_snapshot,
                float(e.monthly_rent_snapshot or 0),
                e.notes or "-",
            ]
            for e in events
        ]
        summary = [("Total Checkouts", str(len(rows)))]
        return REPORT_TYPES[report_type], headers, rows, summary

    raise HTTPException(status_code=400, detail=f"Unknown report type: {report_type}")


@router.get("/types")
def get_report_types(_admin: Admin = Depends(get_current_admin)):
    return [{"key": k, "label": v} for k, v in REPORT_TYPES.items()]


@router.get("/{report_type}")
def preview_report(
    report_type: str,
    billing_month: str | None = Query(None),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    title, headers, rows, summary = _build_report_data(report_type, db, billing_month)
    return {
        "report_type": report_type,
        "title": title,
        "headers": headers,
        "rows": rows,
        "summary": [{"label": k, "value": v} for k, v in summary],
        "count": len(rows),
    }


@router.get("/{report_type}/export")
def export_report(
    report_type: str,
    format: str = Query("csv", pattern="^(csv|excel|xlsx|pdf)$"),
    billing_month: str | None = Query(None),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    title, headers, rows, summary = _build_report_data(report_type, db, billing_month)
    stamp = date.today().strftime("%Y%m%d")

    if format == "csv":
        data = build_csv_bytes(headers, rows)
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{report_type}_{stamp}.csv"'},
        )
    if format in ("excel", "xlsx"):
        data = build_excel_bytes(title, headers, rows)
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{report_type}_{stamp}.xlsx"'},
        )
    data = build_report_pdf_bytes(title, headers, rows, summary)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{report_type}_{stamp}.pdf"'},
    )
