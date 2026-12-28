from datetime import date, datetime
from decimal import Decimal
import re
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


# ---------------------------------------------------------------------------
# Auth Schemas
# ---------------------------------------------------------------------------
class SetupAdminRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=60)
    full_name: str = Field(..., min_length=2, max_length=120)
    email: Optional[str] = Field(None, max_length=160)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def clean_username(cls, v: str) -> str:
        v = v.strip().lower()
        if not re.match(r"^[a-z0-9._-]+$", v):
            raise ValueError("Username may contain only letters, numbers, dots, underscores, and hyphens.")
        return v


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=60)
    password: str = Field(..., min_length=1, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)


class AdminOut(BaseModel):
    id: int
    username: str
    full_name: str
    email: Optional[str] = None
    role: str
    last_login_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    admin: AdminOut


# ---------------------------------------------------------------------------
# Room & Bed Schemas
# ---------------------------------------------------------------------------
class RoomCreate(BaseModel):
    room_number: str = Field(..., min_length=1, max_length=20)
    floor_number: int = Field(1, ge=-2, le=50)
    room_type: str = Field("Double Sharing", min_length=2, max_length=40)
    total_beds: int = Field(..., ge=1, le=20)
    monthly_rent: Decimal = Field(..., ge=0)
    amenities: Optional[str] = Field(None, max_length=500)
    notes: Optional[str] = None

    @field_validator("room_number")
    @classmethod
    def strip_room(cls, v: str) -> str:
        return v.strip().upper()


class RoomUpdate(BaseModel):
    room_number: Optional[str] = Field(None, min_length=1, max_length=20)
    floor_number: Optional[int] = Field(None, ge=-2, le=50)
    room_type: Optional[str] = Field(None, min_length=2, max_length=40)
    total_beds: Optional[int] = Field(None, ge=1, le=20)
    monthly_rent: Optional[Decimal] = Field(None, ge=0)
    amenities: Optional[str] = Field(None, max_length=500)
    notes: Optional[str] = None
    is_active: Optional[bool] = None

    @field_validator("room_number")
    @classmethod
    def strip_room(cls, v: Optional[str]) -> Optional[str]:
        return v.strip().upper() if v is not None else None


class BedOut(BaseModel):
    id: int
    room_id: int
    bed_number: str
    is_occupied: bool
    current_customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    customer_code: Optional[str] = None
    customer_mobile: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class RoomOut(BaseModel):
    id: int
    room_number: str
    floor_number: int
    room_type: str
    total_beds: int
    occupied_beds: int
    available_beds: int
    monthly_rent: float
    amenities: Optional[str] = None
    notes: Optional[str] = None
    is_active: bool
    occupancy_status: Literal["available", "partial", "full"]
    beds: list[BedOut] = []
    created_at: datetime


class AllocateBedRequest(BaseModel):
    customer_id: int
    room_id: int
    bed_id: int
    monthly_rent: Optional[Decimal] = Field(None, ge=0)
    transfer_date: Optional[date] = None
    notes: Optional[str] = Field(None, max_length=500)


# ---------------------------------------------------------------------------
# Customer Schemas
# ---------------------------------------------------------------------------
PHONE_RE = re.compile(r"^[0-9+\-\s]{7,20}$")


class CustomerCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    mobile: str = Field(..., min_length=7, max_length=20)
    email: Optional[str] = Field(None, max_length=160)
    emergency_contact_name: Optional[str] = Field(None, max_length=120)
    emergency_contact_number: str = Field(..., min_length=7, max_length=20)
    address: str = Field(..., min_length=5, max_length=1000)
    id_proof_type: Optional[str] = Field(None, max_length=40)
    id_proof_number: Optional[str] = Field(None, max_length=60)
    joining_date: date = Field(default_factory=date.today)
    expected_checkout_date: Optional[date] = None
    room_id: Optional[int] = None
    bed_id: Optional[int] = None
    monthly_rent: Optional[Decimal] = Field(None, ge=0)
    security_deposit: Decimal = Field(Decimal("0.00"), ge=0)
    rent_due_day: int = Field(5, ge=1, le=28)
    notes: Optional[str] = None
    generate_initial_rent: bool = True

    @field_validator("mobile", "emergency_contact_number")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        cleaned = v.strip()
        if not PHONE_RE.match(cleaned):
            raise ValueError("Please enter a valid contact number (7-20 digits).")
        return cleaned

    @field_validator("full_name", "address")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()


class CustomerUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=120)
    mobile: Optional[str] = Field(None, min_length=7, max_length=20)
    email: Optional[str] = Field(None, max_length=160)
    emergency_contact_name: Optional[str] = Field(None, max_length=120)
    emergency_contact_number: Optional[str] = Field(None, min_length=7, max_length=20)
    address: Optional[str] = Field(None, min_length=5, max_length=1000)
    id_proof_type: Optional[str] = Field(None, max_length=40)
    id_proof_number: Optional[str] = Field(None, max_length=60)
    joining_date: Optional[date] = None
    expected_checkout_date: Optional[date] = None
    room_id: Optional[int] = None
    bed_id: Optional[int] = None
    monthly_rent: Optional[Decimal] = Field(None, ge=0)
    security_deposit: Optional[Decimal] = Field(None, ge=0)
    rent_due_day: Optional[int] = Field(None, ge=1, le=28)
    notes: Optional[str] = None

    @field_validator("mobile", "emergency_contact_number")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not PHONE_RE.match(cleaned):
            raise ValueError("Please enter a valid contact number (7-20 digits).")
        return cleaned


class CheckoutRequest(BaseModel):
    actual_checkout_date: date = Field(default_factory=date.today)
    notes: Optional[str] = Field(None, max_length=500)


class RejoinRequest(BaseModel):
    joining_date: date = Field(default_factory=date.today)
    expected_checkout_date: Optional[date] = None
    room_id: int
    bed_id: int
    monthly_rent: Optional[Decimal] = Field(None, ge=0)
    security_deposit: Optional[Decimal] = Field(None, ge=0)
    notes: Optional[str] = Field(None, max_length=500)


class StayHistoryOut(BaseModel):
    id: int
    room_number_snapshot: str
    bed_number_snapshot: str
    event_type: str
    event_date: date
    expected_checkout_date: Optional[date] = None
    monthly_rent_snapshot: float
    notes: Optional[str] = None
    created_at: datetime


class CustomerOut(BaseModel):
    id: int
    customer_code: str
    full_name: str
    mobile: str
    email: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_number: str
    address: str
    id_proof_type: Optional[str] = None
    id_proof_number: Optional[str] = None
    photo_filename: Optional[str] = None
    joining_date: date
    expected_checkout_date: Optional[date] = None
    actual_checkout_date: Optional[date] = None
    duration_days: int
    room_id: Optional[int] = None
    room_number: Optional[str] = None
    bed_id: Optional[int] = None
    bed_number: Optional[str] = None
    monthly_rent: float
    security_deposit: float
    rent_due_day: int
    status: str
    fee_status: str
    pending_balance: float
    notes: Optional[str] = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Payment Schemas
# ---------------------------------------------------------------------------
class GenerateMonthlyDuesRequest(BaseModel):
    billing_month: str = Field(..., pattern=r"^\d{4}-(0[1-9]|1[0-2])$")


class PaymentCreate(BaseModel):
    customer_id: int
    billing_month: str = Field(..., pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    payment_type: Literal["rent", "deposit", "maintenance", "other"] = "rent"
    amount_due: Decimal = Field(..., ge=0)
    due_date: date
    notes: Optional[str] = None


class RecordConfirmedPaymentRequest(BaseModel):
    amount: Decimal = Field(..., gt=0)
    payment_date: date = Field(default_factory=date.today)
    payment_method: Literal["Cash", "UPI", "Bank Transfer"]
    transaction_reference: Optional[str] = Field(None, max_length=120)
    notes: Optional[str] = Field(None, max_length=500)


class PaymentTransactionOut(BaseModel):
    id: int
    receipt_number: str
    amount: float
    payment_date: date
    payment_method: str
    transaction_reference: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


class PaymentOut(BaseModel):
    id: int
    receipt_number: Optional[str] = None
    customer_id: int
    customer_code: str
    customer_name: str
    customer_mobile: str
    room_number: Optional[str] = None
    bed_number: Optional[str] = None
    billing_month: str
    payment_type: str
    amount_due: float
    amount_paid: float
    pending_balance: float
    due_date: date
    payment_date: Optional[date] = None
    payment_method: Optional[str] = None
    transaction_reference: Optional[str] = None
    status: str
    is_confirmed: bool
    is_overdue: bool
    reminder_sent_at: Optional[datetime] = None
    notes: Optional[str] = None
    transactions: list[PaymentTransactionOut] = []
    created_at: datetime


# ---------------------------------------------------------------------------
# Vaccination Schemas
# ---------------------------------------------------------------------------
class VaccinationCreate(BaseModel):
    customer_id: int
    vaccine_name: str = Field(..., min_length=2, max_length=120)
    vaccination_date: date
    doses_taken: int = Field(1, ge=1, le=20)
    next_dose_date: Optional[date] = None
    status: Literal["partially_vaccinated", "fully_vaccinated", "booster_due", "completed"] = "partially_vaccinated"
    notes: Optional[str] = None


class VaccinationUpdate(BaseModel):
    vaccine_name: Optional[str] = Field(None, min_length=2, max_length=120)
    vaccination_date: Optional[date] = None
    doses_taken: Optional[int] = Field(None, ge=1, le=20)
    next_dose_date: Optional[date] = None
    status: Optional[Literal["partially_vaccinated", "fully_vaccinated", "booster_due", "completed"]] = None
    notes: Optional[str] = None


class VaccinationOut(BaseModel):
    id: int
    customer_id: int
    customer_code: str
    customer_name: str
    room_number: Optional[str] = None
    vaccine_name: str
    vaccination_date: date
    doses_taken: int
    next_dose_date: Optional[date] = None
    status: str
    certificate_filename: Optional[str] = None
    certificate_original_name: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Notification Schemas
# ---------------------------------------------------------------------------
class NotificationOut(BaseModel):
    id: int
    type: str
    severity: str
    title: str
    message: str
    related_entity_type: Optional[str] = None
    related_entity_id: Optional[int] = None
    is_read: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
