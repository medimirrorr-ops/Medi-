"""End-to-end test of the care network: patient → doctor → prescription → nearby shops → order → delivery."""
import io
import json
import os
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.cli import set_verified
from app.main import app, engine

IST = timezone(timedelta(hours=5, minutes=30))
VILLAGE = (26.9124, 75.7873)  # Jaipur


def near(dlat, dlng=0.0):
    return {"lat": VILLAGE[0] + dlat, "lng": VILLAGE[1] + dlng}


@pytest.fixture(scope="module")
def make():
    clients = []

    def _make():
        c = TestClient(app)
        c.__enter__()
        clients.append(c)
        return c

    yield _make
    for c in clients:
        c.__exit__(None, None, None)
    engine.dispose()
    if os.path.exists("test_medimirror.db"):
        os.remove("test_medimirror.db")


def signup(c, role, phone, name, loc=None, **extra):
    body = {"role": role, "phone": phone, "password": "secret-pass-1", "name": name, "pincode": "302001", "address": f"{name} house", "consent": True,
            **(loc or {}), **extra}
    body.setdefault("email", "u" + "".join(ch for ch in phone if ch.isdigit())[-10:] + "@test.in")  # log-in is by email + password
    r = c.post("/v1/auth/signup", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def png():
    b = io.BytesIO()
    Image.new("RGB", (64, 64), (180, 120, 100)).save(b, "PNG")
    return b.getvalue()


def test_full_chain(make):
    patient, doctor, shop_a, shop_b, partner, partner2, stranger = (make() for _ in range(7))
    signup(patient, "patient", "+91 98100 00001", "Sunita Devi", near(0))
    signup(doctor, "doctor", "9810000002", "Dr Meera", near(0.01), doctor={
        "registration_no": "RJ-12345", "specialty": "dermatology", "facility": "District Hospital", "facility_type": "govt_hospital",
        "city": "Jaipur", "fee": 0})
    signup(shop_a, "shop", "9810000003", "Shyam", near(0.02), shop={"shop_name": "Shyam Medical", "license_no": "DL-1"})
    signup(shop_b, "shop", "9810000004", "Far Away", near(0.3), shop={"shop_name": "Far Pharmacy", "license_no": "DL-2"})  # ~33 km
    signup(partner, "partner", "9810000005", "Ravi Kumar", near(0.015), partner={"vehicle": "motorbike"})
    signup(partner2, "partner", "9810000006", "Mohan", near(0.016), partner={"vehicle": "bicycle"})
    signup(stranger, "patient", "9810000007", "Someone Else", near(0.001))

    # Duplicate number and bad login
    assert patient.post("/v1/auth/signup", json={"role": "patient", "phone": "9810000001", "password": "secret-pass-1", "name": "Dup", "consent": True, "otp": "000000"}).status_code == 409
    assert make().post("/v1/auth/login", json={"phone": "9810000001", "password": "wrong-pass"}).status_code == 401
    assert make().post("/v1/auth/login", json={"phone": "+919810000001", "password": "secret-pass-1"}).status_code == 200

    # Unverified doctors are not listed and cannot prescribe
    assert patient.get("/v1/doctors").json() == []
    for p in ("9810000002", "9810000003", "9810000004", "9810000005", "9810000006"):
        set_verified(p, True)
    docs = patient.get("/v1/doctors", params=near(0)).json()
    assert docs[0]["name"] == "Dr Meera" and docs[0]["distance_km"] < 2 and "phone" not in docs[0]

    # Sahayak: a signed-in patient asking about a doctor gets the nearest verified doctors (from their saved
    # location); someone not signed in gets none, and nothing private is in the list
    near_docs = patient.post("/v1/assistant", json={"message": "I want to book a doctor", "lang": "en"}).json()["doctors"]
    assert [d["name"] for d in near_docs] == ["Dr Meera"] and near_docs[0]["distance_km"] < 2
    assert set(near_docs[0]) == {"id", "name", "facility", "city", "specialty", "distance_km"}
    assert make().post("/v1/assistant", json={"message": "I want to book a doctor", "lang": "en"}).json()["doctors"] == []
    assert patient.post("/v1/assistant", json={"message": "How do I install the app?", "lang": "en"}).json()["doctors"] == []

    # Share a skin scan, then book the first free slot tomorrow
    r = patient.post("/v1/scans", files={"file": ("s.png", png(), "image/png")},
                     data={"meta": json.dumps({"outcome": "monitor", "top_class": "akiec", "probabilities": {"akiec": 0.6}, "spot_name": "Left arm"})})
    assert r.status_code == 201, r.text
    scan_id = r.json()["id"]
    day = (datetime.now(IST) + timedelta(days=1)).date().isoformat()
    slots = patient.get(f"/v1/doctors/{docs[0]['id']}/slots", params={"date": day}).json()
    assert slots, "doctor should have free slots tomorrow"
    r = patient.post("/v1/appointments", json={"doctor_id": docs[0]["id"], "start_at": slots[0], "patient_name": "Sunita Devi", "patient_age": 52,
                                               "reason": "Patch on arm", "scan_id": scan_id, "consent": True})
    assert r.status_code == 201, r.text
    appt = r.json()
    assert stranger.post("/v1/appointments", json={"doctor_id": docs[0]["id"], "start_at": slots[0], "patient_name": "X Y", "consent": True}).status_code == 409
    assert slots[0] not in patient.get(f"/v1/doctors/{docs[0]['id']}/slots", params={"date": day}).json()

    # Doctor sees the booking and the shared scan; others cannot see the scan
    assert any(n["kind"] == "appointment_requested" for n in doctor.get("/v1/notifications").json()["items"])
    assert doctor.get(f"/v1/scans/{scan_id}/image").status_code == 200
    assert shop_a.get(f"/v1/scans/{scan_id}/image").status_code == 404
    assert stranger.get(f"/v1/appointments/{appt['id']}").status_code == 404

    # Prescription only after confirming; patient cannot prescribe
    rx_body = {"appointment_id": appt["id"], "diagnosis_note": "Likely actinic keratosis", "advice": "Use sunscreen",
               "items": [{"name": "Fluorouracil cream", "strength": "5%", "form": "cream", "dose": "twice daily", "days": 21, "quantity": "1 tube"},
                         {"name": "Sunscreen SPF 50", "form": "lotion", "quantity": "1"}]}
    assert doctor.post("/v1/prescriptions", data={"data": json.dumps(rx_body)}).status_code == 409
    assert doctor.post(f"/v1/appointments/{appt['id']}/status", json={"status": "confirmed"}).status_code == 200
    assert patient.post(f"/v1/appointments/{appt['id']}/status", json={"status": "completed"}).status_code == 403
    assert patient.post("/v1/prescriptions", data={"data": json.dumps(rx_body)}).status_code == 403
    r = doctor.post("/v1/prescriptions", data={"data": json.dumps(rx_body)}, files={"file": ("rx.png", png(), "image/png")})
    assert r.status_code == 201, r.text
    rx = r.json()
    assert rx["shops_reached"] == 1  # only the shop within 5 km

    # Shop sees medicines but not the diagnosis, and not the file before being chosen
    reqs = shop_a.get("/v1/shop/requests").json()
    assert len(reqs) == 1 and "diagnosis_note" not in json.dumps(reqs) and "Likely actinic" not in json.dumps(reqs)
    assert reqs[0]["patient"] == "Sunita" and len(reqs[0]["items"]) == 2
    assert shop_b.get("/v1/shop/requests").json() == []
    assert shop_a.get(f"/v1/prescriptions/{rx['id']}/file").status_code == 404
    item_ids = [i["id"] for i in reqs[0]["items"]]
    r = shop_a.post(f"/v1/shop/requests/{reqs[0]['id']}/respond", json={"available": {i: True for i in item_ids}, "total_price": 340})
    assert r.status_code == 200, r.text

    # Widening the search reaches no extra shop at 10 km; the far one is 33 km away
    assert patient.post(f"/v1/prescriptions/{rx['id']}/broadcast", json={}).json()["shops_reached"] == 0

    # Patient sees the offer and orders home delivery
    mine = patient.get(f"/v1/prescriptions/{rx['id']}").json()
    offer = mine["offers"][0]
    assert offer["all_available"] and offer["total_price"] == 340 and mine["diagnosis_note"]
    r = patient.post("/v1/orders", json={"request_id": offer["id"], "mode": "delivery"})
    assert r.status_code == 201, r.text
    order = r.json()
    assert order["delivery_fee"] >= 20 and order["delivery_code"] and order["pickup_code"] is None
    assert patient.post("/v1/orders", json={"request_id": offer["id"], "mode": "pickup"}).status_code == 409

    # Shop now sees the patient and the prescription file; prepares the order
    so = shop_a.get(f"/v1/orders/{order['id']}").json()
    assert so["patient"]["phone"] == "9810000001" and "pickup_code" not in so and "delivery_code" not in so
    assert shop_a.get(f"/v1/prescriptions/{rx['id']}/file").status_code == 200
    assert shop_b.get(f"/v1/orders/{order['id']}").status_code == 404
    assert shop_a.post(f"/v1/orders/{order['id']}/handover", json={"code": "0000"}).status_code == 409  # not ready yet
    assert shop_a.post(f"/v1/orders/{order['id']}/ready").status_code == 200

    # Partners see the job (without the exact address); only one can win it
    jobs = partner.get("/v1/jobs").json()
    assert len(jobs["open"]) == 1 and "address" not in json.dumps(jobs["open"])
    job_id = jobs["open"][0]["id"]
    r = partner.post(f"/v1/jobs/{job_id}/accept")
    assert r.status_code == 200, r.text
    assert partner2.post(f"/v1/jobs/{job_id}/accept").status_code == 409
    po = partner.get(f"/v1/orders/{order['id']}").json()
    assert po["drop"]["address"] and po["pickup_code"] and po["items"] == []  # partner never sees medicine names

    # Handover with the pickup code, then delivery with the patient's code
    assert shop_a.post(f"/v1/orders/{order['id']}/handover", json={"code": "9999" if po["pickup_code"] != "9999" else "1111"}).status_code == 400
    assert shop_a.post(f"/v1/orders/{order['id']}/handover", json={"code": po["pickup_code"]}).json()["status"] == "out_for_delivery"
    wrong = "0000" if order["delivery_code"] != "0000" else "1111"
    assert partner.post(f"/v1/orders/{order['id']}/deliver", json={"code": wrong}).status_code == 400
    done = partner.post(f"/v1/orders/{order['id']}/deliver", json={"code": order["delivery_code"]}).json()
    assert done["status"] == "completed"
    earn = partner.get("/v1/partner/earnings").json()
    assert earn["count"] == 1 and earn["total"] == order["delivery_fee"]

    kinds = {n["kind"] for n in patient.get("/v1/notifications").json()["items"]}
    assert {"prescription_ready", "rx_offer", "order_ready", "job_accepted", "order_picked", "order_delivered"} <= kinds

    # Role guards
    assert patient.get("/v1/shop/requests").status_code == 403
    assert shop_a.get("/v1/jobs").status_code == 403
    assert make().get("/v1/auth/me").status_code == 401


def test_restricted_medicine_is_pickup_only(make):
    p, d, s = make(), make(), make()
    signup(p, "patient", "9820000001", "Ramesh", near(0.002))
    signup(d, "doctor", "9820000002", "Dr Khan", near(0.003), doctor={"registration_no": "RJ-2", "facility": "PHC", "specialty": "general"})
    signup(s, "shop", "9820000003", "Lal", near(0.004), shop={"shop_name": "Lal Medical", "license_no": "DL-3"})
    set_verified("9820000002", True)
    set_verified("9820000003", True)
    day = (datetime.now(IST) + timedelta(days=2)).date().isoformat()
    did = p.get("/v1/doctors", params={"q": "Khan"}).json()[0]["id"]
    slot = p.get(f"/v1/doctors/{did}/slots", params={"date": day}).json()[0]
    appt = p.post("/v1/appointments", json={"doctor_id": did, "start_at": slot, "patient_name": "Ramesh", "auto_send_rx": False,
                                             "consent": True}).json()
    d.post(f"/v1/appointments/{appt['id']}/status", json={"status": "confirmed"})
    rx = d.post("/v1/prescriptions", data={"data": json.dumps({"appointment_id": appt["id"], "items": [
        {"name": "Controlled tablet", "restricted": True}]})}).json()
    assert rx["shops_reached"] == 0  # patient said no to automatic sending
    assert p.post(f"/v1/prescriptions/{rx['id']}/broadcast", json={}).json()["shops_reached"] >= 1
    req = [q for q in s.get("/v1/shop/requests").json() if q["patient"] == "Ramesh"][0]
    s.post(f"/v1/shop/requests/{req['id']}/respond", json={"available": {req["items"][0]["id"]: True}})
    offer = p.get(f"/v1/prescriptions/{rx['id']}").json()["offers"][0]
    assert p.post("/v1/orders", json={"request_id": offer["id"], "mode": "delivery"}).status_code == 409
    o = p.post("/v1/orders", json={"request_id": offer["id"], "mode": "pickup"}).json()
    s.post(f"/v1/orders/{o['id']}/ready")
    assert s.post(f"/v1/orders/{o['id']}/handover", json={"code": o["pickup_code"]}).json()["status"] == "completed"


def test_unverified_shop_cannot_answer(make):
    s = make()
    signup(s, "shop", "9830000001", "New Shop", near(0.0), shop={"shop_name": "New", "license_no": "DL-9"})
    assert s.post("/v1/shop/requests/req_x/respond", json={"available": {}}).status_code in (403, 404)
    assert s.get("/v1/auth/me").json()["verified"] is False
