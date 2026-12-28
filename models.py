from datetime import datetime, date
from decimal import Decimal
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Index,
)
from sqlalchemy.orm import relationship
from app.database import Base


class Admin(Base):
    __tablename__ = "admins"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    username = Column(String(60), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(160), unique=True, nullable=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="admin")
    is_active = Column(Boolean, nullable=False, default=True)
    last_login_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class RevokedToken(Base):
    __tablename__ = "revoked_tokens"

    id = Column(Integer, primary_key=True, autoincrement=True)
    jti = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    revoked_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class Room(Base):
    __tablename__ = "rooms"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    room_number = Column(String(20), unique=True, nullable=False, index=True)
    floor_number = Column(Integer, nullable=False, default=1, index=True)
    room_type = Column(String(40), nullable=False, default="Double Sharing")
    total_beds = Column(Integer, nullable=False)
    monthly_rent = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    amenities = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    beds = relationship("Bed", back_populates="room", cascade="all, delete-orphan", order_by="Bed.bed_number")
    customers = relationship("Customer", back_populates="room", foreign_keys="Customer.room_id")


class Bed(Base):
    __tablename__ = "beds"
    __table_args__ = (
        UniqueConstraint("room_id", "bed_number", name="uq_room_bed"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="CASCADE"), nullable=False, index=True)
    bed_number = Column(String(20), nullable=False)
    is_occupied = Column(Boolean, nullable=False, default=False, index=True)
    current_customer_id = Column(
        Integer,
        ForeignKey("customers.id", ondelete="SET NULL", use_alter=True, name="fk_beds_customer"),
        unique=True,
        nullable=True,
    )
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    room = relationship("Room", back_populates="beds")
    current_customer = relationship(
        "Customer",
        foreign_keys=[current_customer_id],
        post_update=True,
    )


class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    customer_code = Column(String(30), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False, index=True)
    mobile = Column(String(20), unique=True, nullable=False, index=True)
    email = Column(String(160), nullable=True)
    emergency_contact_name = Column(String(120), nullable=True)
    emergency_contact_number = Column(String(20), nullable=False)
    address = Column(Text, nullable=False)
    id_proof_type = Column(String(40), nullable=True)
    id_proof_number = Column(String(60), nullable=True)
    photo_filename = Column(String(255), nullable=True)
    joining_date = Column(Date, nullable=False, default=date.today, index=True)
    expected_checkout_date = Column(Date, nullable=True, index=True)
    actual_checkout_date = Column(Date, nullable=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True, index=True)
    bed_id = Column(
        Integer,
        ForeignKey("beds.id", ondelete="SET NULL", use_alter=True, name="fk_customers_bed"),
        unique=True,
        nullable=True,
    )
    monthly_rent = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    security_deposit = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    rent_due_day = Column(Integer, nullable=False, default=5)
    status = Column(
        SAEnum("active", "former", name="customer_status"),
        nullable=False,
        default="active",
        index=True,
    )
    is_demo = Column(Boolean, nullable=False, default=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    room = relationship("Room", back_populates="customers", foreign_keys=[room_id])
    bed = relationship("Bed", foreign_keys=[bed_id], post_update=True)
    stay_history = relationship(
        "StayHistory",
        back_populates="customer",
        cascade="all, delete-orphan",
        order_by="StayHistory.event_date.desc(), StayHistory.id.desc()",
    )
    payments = relationship(
        "Payment",
        back_populates="customer",
        cascade="all, delete-orphan",
        order_by="Payment.billing_month.desc(), Payment.id.desc()",
    )
    vaccinations = relationship(
        "VaccinationRecord",
        back_populates="customer",
        cascade="all, delete-orphan",
        order_by="VaccinationRecord.vaccination_date.desc(), VaccinationRecord.id.desc()",
    )


class StayHistory(Base):
    __tablename__ = "stay_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    room_id = Column(Integer, ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True)
    bed_id = Column(Integer, ForeignKey("beds.id", ondelete="SET NULL"), nullable=True)
    room_number_snapshot = Column(String(20), nullable=False)
    bed_number_snapshot = Column(String(20), nullable=False)
    event_type = Column(
        SAEnum("joined", "room_transfer", "checked_out", "rejoined", name="stay_event_type"),
        nullable=False,
    )
    event_date = Column(Date, nullable=False, index=True)
    expected_checkout_date = Column(Date, nullable=True)
    monthly_rent_snapshot = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    notes = Column(String(500), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    customer = relationship("Customer", back_populates="stay_history")


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (
        UniqueConstraint("customer_id", "billing_month", "payment_type", name="uq_customer_month_type"),
        Index("idx_payments_month_status", "billing_month", "status"),
    )

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    receipt_number = Column(String(40), unique=True, nullable=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    billing_month = Column(String(7), nullable=False, index=True)  # YYYY-MM
    payment_type = Column(
        SAEnum("rent", "deposit", "maintenance", "other", name="payment_type_enum"),
        nullable=False,
        default="rent",
    )
    amount_due = Column(Numeric(10, 2), nullable=False)
    amount_paid = Column(Numeric(10, 2), nullable=False, default=Decimal("0.00"))
    due_date = Column(Date, nullable=False, index=True)
    payment_date = Column(Date, nullable=True)
    payment_method = Column(
        SAEnum("Cash", "UPI", "Bank Transfer", name="payment_method_enum"),
        nullable=True,
    )
    transaction_reference = Column(String(120), nullable=True)
    status = Column(
        SAEnum("pending", "partial", "paid", "overdue", name="payment_status_enum"),
        nullable=False,
        default="pending",
        index=True,
    )
    is_confirmed = Column(Boolean, nullable=False, default=False)
    reminder_sent_at = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    customer = relationship("Customer", back_populates="payments")
    transactions = relationship(
        "PaymentTransaction",
        back_populates="payment",
        cascade="all, delete-orphan",
        order_by="PaymentTransaction.payment_date.desc(), PaymentTransaction.id.desc()",
    )


class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    payment_id = Column(Integer, ForeignKey("payments.id", ondelete="CASCADE"), nullable=False, index=True)
    receipt_number = Column(String(40), unique=True, nullable=False)
    amount = Column(Numeric(10, 2), nullable=False)
    payment_date = Column(Date, nullable=False, index=True)
    payment_method = Column(
        SAEnum("Cash", "UPI", "Bank Transfer", name="tx_payment_method_enum"),
        nullable=False,
    )
    transaction_reference = Column(String(120), nullable=True)
    notes = Column(String(500), nullable=True)
    recorded_by_admin_id = Column(Integer, ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    payment = relationship("Payment", back_populates="transactions")


class VaccinationRecord(Base):
    __tablename__ = "vaccination_records"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    vaccine_name = Column(String(120), nullable=False)
    vaccination_date = Column(Date, nullable=False)
    doses_taken = Column(Integer, nullable=False, default=1)
    next_dose_date = Column(Date, nullable=True, index=True)
    status = Column(
        SAEnum("partially_vaccinated", "fully_vaccinated", "booster_due", "completed", name="vax_status_enum"),
        nullable=False,
        default="partially_vaccinated",
    )
    certificate_filename = Column(String(255), nullable=True)
    certificate_original_name = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    customer = relationship("Customer", back_populates="vaccinations")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    type = Column(
        SAEnum(
            "fee_due",
            "fee_overdue",
            "new_customer",
            "upcoming_checkout",
            "vaccine_due",
            "system",
            name="notif_type_enum",
        ),
        nullable=False,
        index=True,
    )
    severity = Column(
        SAEnum("info", "warning", "danger", "success", name="notif_severity_enum"),
        nullable=False,
        default="info",
    )
    title = Column(String(180), nullable=False)
    message = Column(Text, nullable=False)
    dedupe_key = Column(String(180), unique=True, nullable=True)
    related_entity_type = Column(String(40), nullable=True)
    related_entity_id = Column(Integer, nullable=True)
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
