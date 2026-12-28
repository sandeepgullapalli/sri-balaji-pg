import os
import tempfile
from datetime import date, timedelta
import pytest
from fastapi.testclient import TestClient

# Point tests to an isolated temporary SQLite database before importing app
_tmp = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.name}"
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp(prefix="pg_test_uploads_")

from app.main import app  # noqa: E402
from app.database import Base, engine  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(bind=engine)
    if os.path.exists(_tmp.name):
        try:
            os.remove(_tmp.name)
        except OSError:
            pass


def test_full_pg_workflow(client: TestClient):
    # 1. Health check
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    # 2. Unauthorized access is blocked
    assert client.get("/api/customers").status_code == 401
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/vaccinations").status_code == 401

    # 3. Initial admin setup
    r = client.get("/api/auth/status")
    assert r.json()["setup_required"] is True

    r = client.post("/api/auth/setup", json={
        "username": "testadmin",
        "full_name": "Test Administrator",
        "email": "admin@test.local",
        "password": "StrongPassword123!",
    })
    assert r.status_code == 201
    token = r.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Second setup must be forbidden
    assert client.post("/api/auth/setup", json={
        "username": "hacker",
        "full_name": "Bad Actor",
        "password": "StrongPassword123!",
    }).status_code == 403

    # 4. Create rooms
    r1 = client.post("/api/rooms", headers=headers, json={
        "room_number": "101",
        "floor_number": 1,
        "room_type": "Double Sharing",
        "total_beds": 2,
        "monthly_rent": 8500,
    })
    assert r1.status_code == 201
    room1 = r1.json()
    assert room1["occupancy_status"] == "available"
    assert len(room1["beds"]) == 2
    bed1_id = room1["beds"][0]["id"]
    bed2_id = room1["beds"][1]["id"]

    # Duplicate room prevented
    assert client.post("/api/rooms", headers=headers, json={
        "room_number": "101",
        "floor_number": 1,
        "room_type": "Single",
        "total_beds": 1,
        "monthly_rent": 10000,
    }).status_code == 409

    # 5. Create customer and allocate bed 1
    c1_resp = client.post("/api/customers", headers=headers, json={
        "full_name": "Arjun Nair",
        "mobile": "+91 90000 11111",
        "emergency_contact_number": "+91 90000 11110",
        "address": "MG Road, Bengaluru",
        "joining_date": date.today().isoformat(),
        "expected_checkout_date": (date.today() + timedelta(days=10)).isoformat(),
        "room_id": room1["id"],
        "bed_id": bed1_id,
        "security_deposit": 17000,
    })
    assert c1_resp.status_code == 201
    c1 = c1_resp.json()
    assert c1["monthly_rent"] == 8500.0
    assert c1["fee_status"] in ("pending", "overdue")

    # Duplicate mobile prevented
    assert client.post("/api/customers", headers=headers, json={
        "full_name": "Duplicate Person",
        "mobile": "+91 90000 11111",
        "emergency_contact_number": "+91 90000 22220",
        "address": "Some Street",
    }).status_code == 409

    # Double allocation of occupied bed prevented
    assert client.post("/api/customers", headers=headers, json={
        "full_name": "Second Person",
        "mobile": "+91 90000 22222",
        "emergency_contact_number": "+91 90000 22220",
        "address": "Some Street",
        "room_id": room1["id"],
        "bed_id": bed1_id,
    }).status_code == 409

    # Room status should now be partial (yellow)
    room_check = client.get(f"/api/rooms/{room1['id']}", headers=headers).json()
    assert room_check["occupancy_status"] == "partial"
    assert room_check["occupied_beds"] == 1
    assert room_check["available_beds"] == 1

    # 6. Upload customer photo & fetch via authenticated endpoint
    photo_bytes = b"\x89PNG\r\n\x1a\nfake-png-content"
    up_photo = client.post(
        f"/api/customers/{c1['id']}/photo",
        headers=headers,
        files={"file": ("avatar.png", photo_bytes, "image/png")},
    )
    assert up_photo.status_code == 200
    assert client.get(f"/api/customers/{c1['id']}/photo").status_code == 401
    assert client.get(f"/api/customers/{c1['id']}/photo", headers=headers).status_code == 200

    # 7. Fee management: auto-generated invoice must NOT be paid yet
    payments = client.get(f"/api/payments?customer_id={c1['id']}", headers=headers).json()
    assert len(payments) == 1
    inv = payments[0]
    assert inv["status"] in ("pending", "overdue")
    assert inv["is_confirmed"] is False

    # Partial confirmed payment without UTR on UPI fails validation
    bad_pay = client.post(f"/api/payments/{inv['id']}/record", headers=headers, json={
        "amount": 4000,
        "payment_date": date.today().isoformat(),
        "payment_method": "UPI",
    })
    assert bad_pay.status_code == 400

    # Valid partial confirmed payment
    part_pay = client.post(f"/api/payments/{inv['id']}/record", headers=headers, json={
        "amount": 4000,
        "payment_date": date.today().isoformat(),
        "payment_method": "UPI",
        "transaction_reference": "UTR123456",
    })
    assert part_pay.status_code == 200
    assert part_pay.json()["amount_paid"] == 4000.0
    assert part_pay.json()["pending_balance"] == 4500.0

    # Remaining balance via Cash
    full_pay = client.post(f"/api/payments/{inv['id']}/record", headers=headers, json={
        "amount": 4500,
        "payment_date": date.today().isoformat(),
        "payment_method": "Cash",
    })
    assert full_pay.status_code == 200
    assert full_pay.json()["status"] == "paid"
    assert full_pay.json()["is_confirmed"] is True

    # Download receipt PDF
    pdf = client.get(f"/api/payments/{inv['id']}/receipt", headers=headers)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content[:4] == b"%PDF"

    # 8. Vaccination record + private certificate
    vax = client.post("/api/vaccinations", headers=headers, json={
        "customer_id": c1["id"],
        "vaccine_name": "Hepatitis B",
        "vaccination_date": date.today().isoformat(),
        "doses_taken": 1,
        "next_dose_date": (date.today() + timedelta(days=10)).isoformat(),
        "status": "partially_vaccinated",
    })
    assert vax.status_code == 201
    vax_id = vax.json()["id"]
    up_cert = client.post(
        f"/api/vaccinations/{vax_id}/certificate",
        headers=headers,
        files={"file": ("cert.pdf", b"%PDF-1.4 cert", "application/pdf")},
    )
    assert up_cert.status_code == 200
    assert client.get(f"/api/vaccinations/{vax_id}/certificate").status_code == 401
    assert client.get(f"/api/vaccinations/{vax_id}/certificate", headers=headers).status_code == 200

    # 9. Transfer customer to bed 2
    alloc = client.post("/api/rooms/allocate", headers=headers, json={
        "customer_id": c1["id"],
        "room_id": room1["id"],
        "bed_id": bed2_id,
    })
    assert alloc.status_code == 200
    beds_after = {b["id"]: b["is_occupied"] for b in alloc.json()["beds"]}
    assert beds_after[bed1_id] is False
    assert beds_after[bed2_id] is True

    # 10. Dashboard & Reports exports (CSV, Excel, PDF)
    dash = client.get("/api/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["stats"]["total_customers"] == 1
    assert dash.json()["stats"]["occupied_beds"] == 1

    for fmt in ("csv", "excel", "pdf"):
        exp = client.get(f"/api/reports/active_customers/export?format={fmt}", headers=headers)
        assert exp.status_code == 200
        assert len(exp.content) > 50

    # 11. Notifications generated
    notifs = client.get("/api/notifications", headers=headers).json()
    assert len(notifs) >= 1

    # 12. Checkout releases bed automatically
    co = client.post(f"/api/customers/{c1['id']}/checkout", headers=headers, json={
        "actual_checkout_date": date.today().isoformat(),
        "notes": "Completed stay",
    })
    assert co.status_code == 200
    assert co.json()["status"] == "former"
    room_after = client.get(f"/api/rooms/{room1['id']}", headers=headers).json()
    assert room_after["occupancy_status"] == "available"
    assert room_after["occupied_beds"] == 0

    # 13. Demo mode seed & clean removal
    seed = client.post("/api/demo/seed", headers=headers, json={})
    assert seed.status_code == 200
    assert seed.json()["customers_created"] >= 5
    clear = client.delete("/api/demo/clear", headers=headers)
    assert clear.status_code == 200
    assert clear.json()["customers_deleted"] >= 5

    # Real customer remains intact!
    assert client.get(f"/api/customers/{c1['id']}", headers=headers).status_code == 200

    # 14. Logout invalidates token server-side
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401
