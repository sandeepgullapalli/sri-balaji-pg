"""
Optional Demo Mode seeding & cleanup.
NEVER runs automatically. Must be explicitly triggered by an authenticated admin.
"""
from datetime import date, timedelta
from decimal import Decimal
from sqlalchemy.orm import Session
from app.models import (
    Bed,
    Customer,
    Notification,
    Payment,
    PaymentTransaction,
    Room,
    StayHistory,
    VaccinationRecord,
)
from app.services.notifications import generate_system_notifications


def _month_offset(months_back: int) -> tuple[str, int, int]:
    today = date.today()
    y, m = today.year, today.month - months_back
    while m <= 0:
        m += 12
        y -= 1
    return f"{y:04d}-{m:02d}", y, m


def seed_demo_data(db: Session, admin_id: int | None = None) -> dict:
    existing_demo = db.query(Room).filter(Room.is_demo == True).count() + db.query(Customer).filter(Customer.is_demo == True).count()
    if existing_demo > 0:
        return {"already_loaded": True, "message": "Demo data is already loaded."}

    rooms_spec = [
        ("101", 1, "Single AC", 1, Decimal("12500.00"), "AC, Wi-Fi, Attached Bath, Study Desk"),
        ("102", 1, "Double Sharing", 2, Decimal("8500.00"), "Wi-Fi, Attached Bath, Wardrobe, Geyser"),
        ("103", 1, "Triple Sharing", 3, Decimal("6500.00"), "Wi-Fi, Shared Bath, Balcony, Ceiling Fan"),
        ("201", 2, "Double Sharing AC", 2, Decimal("9800.00"), "AC, Wi-Fi, Attached Bath, Smart TV"),
        ("202", 2, "Triple Sharing AC", 3, Decimal("7500.00"), "AC, Wi-Fi, Attached Bath, Laundry"),
        ("301", 3, "Single Deluxe", 1, Decimal("14000.00"), "AC, Wi-Fi, Mini Fridge, Balcony"),
    ]

    created_rooms: dict[str, Room] = {}
    created_beds: dict[tuple[str, str], Bed] = {}

    for rnum, floor, rtype, total, rent, amenities in rooms_spec:
        existing_r = db.query(Room).filter(Room.room_number == rnum).first()
        if existing_r:
            continue
        room = Room(
            room_number=rnum,
            floor_number=floor,
            room_type=rtype,
            total_beds=total,
            monthly_rent=rent,
            amenities=amenities,
            is_demo=True,
        )
        db.add(room)
        db.flush()
        created_rooms[rnum] = room
        for i in range(1, total + 1):
            bnum = f"B{i}"
            bed = Bed(room_id=room.id, bed_number=bnum, is_occupied=False)
            db.add(bed)
            db.flush()
            created_beds[(rnum, bnum)] = bed

    today = date.today()
    customers_spec = [
        ("DEMO-001", "Aarav Sharma", "+91 98100 11223", "Rajesh Sharma", "+91 98100 11220", "Indiranagar, Bengaluru", "101", "B1", today - timedelta(days=140), today + timedelta(days=12), Decimal("12500.00"), Decimal("25000.00"), "active"),
        ("DEMO-002", "Priya Nair", "+91 98200 22334", "Suresh Nair", "+91 98200 22330", "Kochi, Kerala", "102", "B1", today - timedelta(days=110), None, Decimal("8500.00"), Decimal("17000.00"), "active"),
        ("DEMO-003", "Rohan Verma", "+91 98300 33445", "Meena Verma", "+91 98300 33440", "Lucknow, UP", "102", "B2", today - timedelta(days=95), today + timedelta(days=45), Decimal("8500.00"), Decimal("17000.00"), "active"),
        ("DEMO-004", "Sneha Kulkarni", "+91 98400 44556", "Anil Kulkarni", "+91 98400 44550", "Pune, Maharashtra", "103", "B1", today - timedelta(days=65), None, Decimal("6500.00"), Decimal("13000.00"), "active"),
        ("DEMO-005", "Vikram Reddy", "+91 98500 55667", "Lakshmi Reddy", "+91 98500 55660", "Hyderabad, Telangana", "201", "B1", today - timedelta(days=40), today + timedelta(days=8), Decimal("9800.00"), Decimal("19600.00"), "active"),
        ("DEMO-006", "Ananya Iyer", "+91 98600 66778", "Ramesh Iyer", "+91 98600 66770", "Chennai, Tamil Nadu", "202", "B1", today - timedelta(days=18), None, Decimal("7500.00"), Decimal("15000.00"), "active"),
        ("DEMO-007", "Kabir Mehta", "+91 98700 77889", "Sonia Mehta", "+91 98700 77880", "Ahmedabad, Gujarat", "202", "B2", today - timedelta(days=8), None, Decimal("7500.00"), Decimal("15000.00"), "active"),
        ("DEMO-008", "Divya Menon", "+91 98800 88990", "Gopal Menon", "+91 98800 88991", "Thrissur, Kerala", None, None, today - timedelta(days=200), today - timedelta(days=25), Decimal("9800.00"), Decimal("19600.00"), "former"),
    ]

    created_customers: list[Customer] = []
    for (
        code, name, mobile, ec_name, ec_num, addr, rnum, bnum,
        join_dt, exp_out, rent, dep, status
    ) in customers_spec:
        if db.query(Customer).filter(Customer.mobile == mobile).first():
            continue
        room = created_rooms.get(rnum) if rnum else None
        bed = created_beds.get((rnum, bnum)) if (rnum and bnum) else None
        c = Customer(
            customer_code=code,
            full_name=name,
            mobile=mobile,
            email=f"{name.lower().replace(' ', '.')}@example.com",
            emergency_contact_name=ec_name,
            emergency_contact_number=ec_num,
            address=addr,
            id_proof_type="Aadhaar",
            id_proof_number="XXXX-XXXX-DEMO",
            joining_date=join_dt,
            expected_checkout_date=exp_out if status == "active" else None,
            actual_checkout_date=(today - timedelta(days=25)) if status == "former" else None,
            room_id=room.id if (room and status == "active") else None,
            bed_id=bed.id if (bed and status == "active") else None,
            monthly_rent=rent,
            security_deposit=dep,
            rent_due_day=5,
            status=status,
            is_demo=True,
            notes="Optional demo record.",
        )
        db.add(c)
        db.flush()
        if status == "active" and bed:
            bed.is_occupied = True
            bed.current_customer_id = c.id
        db.add(
            StayHistory(
                customer_id=c.id,
                room_id=room.id if room else None,
                bed_id=bed.id if bed else None,
                room_number_snapshot=rnum or "201",
                bed_number_snapshot=bnum or "B2",
                event_type="joined",
                event_date=join_dt,
                expected_checkout_date=exp_out,
                monthly_rent_snapshot=rent,
                notes="Initial demo check-in",
            )
        )
        if status == "former":
            db.add(
                StayHistory(
                    customer_id=c.id,
                    room_id=None,
                    bed_id=None,
                    room_number_snapshot="201",
                    bed_number_snapshot="B2",
                    event_type="checked_out",
                    event_date=today - timedelta(days=25),
                    monthly_rent_snapshot=rent,
                    notes="Completed stay (demo)",
                )
            )
        created_customers.append(c)

    # Create 4 months of payment history for realistic Recharts visualizations
    methods = ["UPI", "Bank Transfer", "Cash"]
    tx_counter = 1
    for idx, c in enumerate(created_customers):
        for m_back in [3, 2, 1, 0]:
            bmonth, yr, mo = _month_offset(m_back)
            due_dt = date(yr, mo, 5)
            if c.joining_date > due_dt + timedelta(days=25):
                continue
            if c.status == "former" and m_back == 0:
                continue

            is_paid = True
            is_partial = False
            if m_back == 0 and idx in (3, 4):
                is_paid = False
            elif m_back == 0 and idx == 5:
                is_paid = False
                is_partial = True
            elif m_back == 1 and idx == 4:
                is_paid = False

            # Set realistic due date for current month pending so alerts showcase nicely
            if m_back == 0 and idx == 3:
                due_dt = today + timedelta(days=3)
            elif m_back == 0 and idx == 4:
                due_dt = today - timedelta(days=5)

            paid_amt = Decimal("0.00")
            if is_paid:
                paid_amt = c.monthly_rent
            elif is_partial:
                paid_amt = (c.monthly_rent / Decimal("2")).quantize(Decimal("0.01"))

            status = "paid" if is_paid else ("partial" if is_partial else ("overdue" if due_dt < today else "pending"))
            receipt_no = f"DEMO-RCP-{tx_counter:04d}" if paid_amt > 0 else None
            method = methods[(idx + m_back) % 3] if paid_amt > 0 else None
            pdate = min(today, due_dt) if paid_amt > 0 else None

            p = Payment(
                receipt_number=receipt_no,
                customer_id=c.id,
                billing_month=bmonth,
                payment_type="rent",
                amount_due=c.monthly_rent,
                amount_paid=paid_amt,
                due_date=due_dt,
                payment_date=pdate,
                payment_method=method,
                transaction_reference=(f"TXN{100000 + tx_counter}" if method in ("UPI", "Bank Transfer") else None),
                status=status,
                is_confirmed=paid_amt > 0,
                notes="Demo billing entry",
            )
            db.add(p)
            db.flush()

            if paid_amt > 0:
                db.add(
                    PaymentTransaction(
                        payment_id=p.id,
                        receipt_number=receipt_no,
                        amount=paid_amt,
                        payment_date=pdate,
                        payment_method=method,
                        transaction_reference=p.transaction_reference,
                        notes="Confirmed demo payment",
                        recorded_by_admin_id=admin_id,
                    )
                )
                tx_counter += 1

    # Vaccination records (optional private health records)
    vax_specs = [
        (0, "Covishield", today - timedelta(days=400), 2, None, "fully_vaccinated"),
        (1, "Covaxin", today - timedelta(days=300), 2, None, "completed"),
        (2, "Influenza (Flu Shot)", today - timedelta(days=35), 1, today + timedelta(days=10), "booster_due"),
        (4, "Hepatitis B", today - timedelta(days=60), 1, today + timedelta(days=5), "partially_vaccinated"),
    ]
    for c_idx, vname, vdate, doses, next_d, vstatus in vax_specs:
        if c_idx < len(created_customers):
            db.add(
                VaccinationRecord(
                    customer_id=created_customers[c_idx].id,
                    vaccine_name=vname,
                    vaccination_date=vdate,
                    doses_taken=doses,
                    next_dose_date=next_d,
                    status=vstatus,
                    notes="Optional demo vaccination record.",
                )
            )

    db.commit()
    generate_system_notifications(db)
    return {
        "already_loaded": False,
        "rooms_created": len(created_rooms),
        "customers_created": len(created_customers),
        "message": "Demo data loaded successfully.",
    }


def clear_demo_data(db: Session) -> dict:
    demo_customers = db.query(Customer).filter(Customer.is_demo == True).all()
    c_ids = [c.id for c in demo_customers]
    for c in demo_customers:
        if c.bed_id:
            bed = db.query(Bed).filter(Bed.id == c.bed_id).first()
            if bed:
                bed.is_occupied = False
                bed.current_customer_id = None
        c.bed_id = None
        c.room_id = None
    db.flush()

    for c in demo_customers:
        db.delete(c)
    db.flush()

    demo_rooms = db.query(Room).filter(Room.is_demo == True).all()
    rooms_deleted = 0
    for r in demo_rooms:
        still_used = db.query(Customer).filter(Customer.room_id == r.id).count()
        if still_used == 0:
            db.delete(r)
            rooms_deleted += 1

    # Remove notifications referencing deleted demo records
    if c_ids:
        db.query(Notification).filter(
            Notification.related_entity_type == "customer",
            Notification.related_entity_id.in_(c_ids),
        ).delete(synchronize_session=False)
    db.query(Notification).filter(Notification.dedupe_key.like("fee_%")).delete(synchronize_session=False)
    db.query(Notification).filter(Notification.dedupe_key.like("vaccine_%")).delete(synchronize_session=False)
    db.query(Notification).filter(Notification.dedupe_key.like("upcoming_checkout:%")).delete(synchronize_session=False)

    db.commit()
    return {
        "customers_deleted": len(c_ids),
        "rooms_deleted": rooms_deleted,
        "message": "All demo records removed.",
    }
