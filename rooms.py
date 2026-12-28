from datetime import date
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Admin, Bed, Customer, Room, StayHistory
from app.schemas import AllocateBedRequest, BedOut, RoomCreate, RoomOut, RoomUpdate
from app.security import get_current_admin

router = APIRouter(prefix="/api/rooms", tags=["Rooms"])


def serialize_room(room: Room) -> RoomOut:
    beds = sorted(room.beds, key=lambda b: b.bed_number)
    occupied = sum(1 for b in beds if b.is_occupied)
    total = len(beds)
    available = max(0, total - occupied)
    if occupied == 0:
        occ_status = "available"
    elif occupied >= total and total > 0:
        occ_status = "full"
    else:
        occ_status = "partial"

    bed_items = [
        BedOut(
            id=b.id,
            room_id=b.room_id,
            bed_number=b.bed_number,
            is_occupied=b.is_occupied,
            current_customer_id=b.current_customer_id,
            customer_name=b.current_customer.full_name if b.current_customer else None,
            customer_code=b.current_customer.customer_code if b.current_customer else None,
            customer_mobile=b.current_customer.mobile if b.current_customer else None,
        )
        for b in beds
    ]
    return RoomOut(
        id=room.id,
        room_number=room.room_number,
        floor_number=room.floor_number,
        room_type=room.room_type,
        total_beds=total,
        occupied_beds=occupied,
        available_beds=available,
        monthly_rent=float(room.monthly_rent or 0),
        amenities=room.amenities,
        notes=room.notes,
        is_active=room.is_active,
        occupancy_status=occ_status,
        beds=bed_items,
        created_at=room.created_at,
    )


@router.get("", response_model=list[RoomOut])
def list_rooms(
    floor: int | None = Query(None),
    room_type: str | None = Query(None),
    occupancy: str | None = Query(None, pattern="^(available|partial|full)$"),
    search: str | None = Query(None),
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    q = db.query(Room).options(joinedload(Room.beds).joinedload(Bed.current_customer))
    if floor is not None:
        q = q.filter(Room.floor_number == floor)
    if room_type:
        q = q.filter(Room.room_type == room_type)
    if search:
        s = f"%{search.strip()}%"
        q = q.filter((Room.room_number.ilike(s)) | (Room.room_type.ilike(s)) | (Room.amenities.ilike(s)))
    rooms = q.order_by(Room.floor_number.asc(), Room.room_number.asc()).all()
    items = [serialize_room(r) for r in rooms]
    if occupancy:
        items = [r for r in items if r.occupancy_status == occupancy]
    return items


@router.get("/{room_id}", response_model=RoomOut)
def get_room(
    room_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    room = (
        db.query(Room)
        .options(joinedload(Room.beds).joinedload(Bed.current_customer))
        .filter(Room.id == room_id)
        .first()
    )
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    return serialize_room(room)


@router.post("", response_model=RoomOut, status_code=status.HTTP_201_CREATED)
def create_room(
    payload: RoomCreate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    exists = db.query(Room).filter(Room.room_number == payload.room_number).first()
    if exists:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Room {payload.room_number} already exists.",
        )
    room = Room(
        room_number=payload.room_number,
        floor_number=payload.floor_number,
        room_type=payload.room_type.strip(),
        total_beds=payload.total_beds,
        monthly_rent=payload.monthly_rent,
        amenities=payload.amenities.strip() if payload.amenities else None,
        notes=payload.notes.strip() if payload.notes else None,
    )
    db.add(room)
    db.flush()

    for i in range(1, payload.total_beds + 1):
        db.add(Bed(room_id=room.id, bed_number=f"B{i}", is_occupied=False))

    db.commit()
    db.refresh(room)
    return serialize_room(
        db.query(Room)
        .options(joinedload(Room.beds).joinedload(Bed.current_customer))
        .filter(Room.id == room.id)
        .first()
    )


@router.put("/{room_id}", response_model=RoomOut)
def update_room(
    room_id: int,
    payload: RoomUpdate,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    room = (
        db.query(Room)
        .options(joinedload(Room.beds))
        .filter(Room.id == room_id)
        .first()
    )
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")

    if payload.room_number and payload.room_number != room.room_number:
        dup = db.query(Room).filter(Room.room_number == payload.room_number, Room.id != room_id).first()
        if dup:
            raise HTTPException(status_code=409, detail=f"Room {payload.room_number} already exists.")
        room.room_number = payload.room_number

    if payload.floor_number is not None:
        room.floor_number = payload.floor_number
    if payload.room_type is not None:
        room.room_type = payload.room_type.strip()
    if payload.monthly_rent is not None:
        room.monthly_rent = payload.monthly_rent
    if payload.amenities is not None:
        room.amenities = payload.amenities.strip() or None
    if payload.notes is not None:
        room.notes = payload.notes.strip() or None
    if payload.is_active is not None:
        room.is_active = payload.is_active

    if payload.total_beds is not None and payload.total_beds != len(room.beds):
        existing_beds = sorted(room.beds, key=lambda b: b.bed_number)
        occupied_count = sum(1 for b in existing_beds if b.is_occupied)
        if payload.total_beds < occupied_count:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot reduce capacity to {payload.total_beds}; {occupied_count} bed(s) are currently occupied.",
            )
        if payload.total_beds > len(existing_beds):
            existing_nums = {b.bed_number for b in existing_beds}
            idx = 1
            while len(existing_nums) < payload.total_beds:
                candidate = f"B{idx}"
                if candidate not in existing_nums:
                    db.add(Bed(room_id=room.id, bed_number=candidate, is_occupied=False))
                    existing_nums.add(candidate)
                idx += 1
        else:
            to_remove = len(existing_beds) - payload.total_beds
            removable = [b for b in reversed(existing_beds) if not b.is_occupied]
            for bed in removable[:to_remove]:
                db.delete(bed)
        room.total_beds = payload.total_beds

    db.commit()
    return serialize_room(
        db.query(Room)
        .options(joinedload(Room.beds).joinedload(Bed.current_customer))
        .filter(Room.id == room.id)
        .first()
    )


@router.delete("/{room_id}")
def delete_room(
    room_id: int,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    room = db.query(Room).options(joinedload(Room.beds)).filter(Room.id == room_id).first()
    if not room:
        raise HTTPException(status_code=404, detail="Room not found.")
    if any(b.is_occupied for b in room.beds):
        raise HTTPException(
            status_code=400,
            detail="Cannot delete room with occupied beds. Transfer or check out customers first.",
        )
    db.delete(room)
    db.commit()
    return {"message": f"Room {room.room_number} deleted."}


@router.post("/allocate", response_model=RoomOut)
def allocate_or_transfer_bed(
    payload: AllocateBedRequest,
    _admin: Admin = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """Allocate or transfer a customer to a room/bed while preventing double allocation."""
    customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found.")
    if customer.status != "active":
        raise HTTPException(status_code=400, detail="Only active customers can be allocated a bed. Use Rejoin for former customers.")

    target_room = db.query(Room).filter(Room.id == payload.room_id).first()
    if not target_room:
        raise HTTPException(status_code=404, detail="Target room not found.")

    target_bed = db.query(Bed).filter(Bed.id == payload.bed_id, Bed.room_id == target_room.id).first()
    if not target_bed:
        raise HTTPException(status_code=404, detail="Selected bed does not belong to the chosen room.")

    if target_bed.is_occupied and target_bed.current_customer_id != customer.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bed {target_bed.bed_number} in Room {target_room.room_number} is already occupied.",
        )

    is_transfer = customer.bed_id is not None and customer.bed_id != target_bed.id

    # Free previous bed if different
    if customer.bed_id and customer.bed_id != target_bed.id:
        old_bed = db.query(Bed).filter(Bed.id == customer.bed_id).first()
        if old_bed:
            old_bed.is_occupied = False
            old_bed.current_customer_id = None

    # Assign new bed
    customer.room_id = target_room.id
    customer.bed_id = target_bed.id
    target_bed.is_occupied = True
    target_bed.current_customer_id = customer.id

    new_rent = payload.monthly_rent if payload.monthly_rent is not None else target_room.monthly_rent
    customer.monthly_rent = Decimal(str(new_rent))

    db.add(
        StayHistory(
            customer_id=customer.id,
            room_id=target_room.id,
            bed_id=target_bed.id,
            room_number_snapshot=target_room.room_number,
            bed_number_snapshot=target_bed.bed_number,
            event_type="room_transfer" if is_transfer else "joined",
            event_date=payload.transfer_date or date.today(),
            expected_checkout_date=customer.expected_checkout_date,
            monthly_rent_snapshot=customer.monthly_rent,
            notes=payload.notes or ("Room transferred" if is_transfer else "Room allocated"),
        )
    )
    db.commit()

    return serialize_room(
        db.query(Room)
        .options(joinedload(Room.beds).joinedload(Bed.current_customer))
        .filter(Room.id == target_room.id)
        .first()
    )
