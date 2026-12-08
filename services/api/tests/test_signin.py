"""Sign-in methods (email or phone + password, password reset, Google; no codes for log-in or sign-up), registration details (ABHA), support tickets, live stats,
queue tokens and saved scans."""
import io
import json
import os
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import google_signin, routes_auth
from app.cli import create_admin, set_verified
from app.config import settings
from app.main import app, engine

IST = timezone(timedelta(hours=5, minutes=30))
PW = "secret-pass-1"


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


def code(c, ident, purpose="reset"):
    r = c.post("/v1/auth/otp", json={"phone": ident, "purpose": purpose})
    assert r.status_code == 200, r.text
    return r.json().get("dev_code")


def signup(c, phone, name, role="patient", **extra):
    extra.setdefault("email", f"u{phone[-10:]}@test.in")
    body = {"role": role, "phone": phone, "password": PW, "name": name, "consent": True, **extra}
    r = c.post("/v1/auth/signup", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_signup_needs_no_code_but_an_email_and_login_works_by_email_or_phone(make):
    c = make()
    p = c.get("/v1/auth/providers").json()
    assert p["otp"] is False and p["password"] and p["google_client_id"] is None
    body = {"role": "patient", "phone": "9500000001", "password": PW, "name": "Kiran", "consent": True}
    assert c.post("/v1/auth/signup", json=body).status_code == 422  # no email: you log in with it
    assert c.post("/v1/auth/otp", json={"phone": "9500000001", "purpose": "signup"}).status_code == 422  # no sign-up codes
    assert c.post("/v1/auth/login/otp", json={"phone": "9500000001", "code": "123456"}).status_code in (404, 405)
    me = c.post("/v1/auth/signup", json={**body, "email": "Kiran@Example.in"})
    assert me.status_code == 201, me.text
    assert me.json()["email"] == "kiran@example.in"
    for ident in ("kiran@example.in", " KIRAN@example.in", "9500000001", "+91 95000 00001"):
        r = make().post("/v1/auth/login", json={"login": ident, "password": PW})
        assert r.status_code == 200, (ident, r.text)
    assert make().post("/v1/auth/login", json={"phone": "kiran@example.in", "password": PW}).status_code == 200  # older field
    bad = make().post("/v1/auth/login", json={"login": "kiran@example.in", "password": "wrong-pass-9"})
    assert bad.status_code == 401 and "email" in bad.json()["detail"]
    assert make().post("/v1/auth/login", json={"login": "nobody@example.in", "password": PW}).status_code == 401


def test_abha_and_profile_fields(make):
    c = make()
    phone = "9500000002"
    base = {"role": "patient", "phone": phone, "password": PW, "name": "Lata", "consent": True, "email": "Lata@Example.in"}
    assert c.post("/v1/auth/signup", json={**base, "abha": "1234"}).status_code == 422
    me = c.post("/v1/auth/signup", json={**base, "abha": "12 3456 7890 1234", "age": 41, "sex": "female"}).json()
    assert me["abha"] == "12-3456-7890-1234" and me["age"] == 41 and me["sex"] == "female" and me["email"] == "lata@example.in"
    assert c.patch("/v1/auth/me", json={"abha": "98765432109876"}).json()["abha"] == "98-7654-3210-9876"
    # duplicate email or number
    other = make()
    assert other.post("/v1/auth/signup", json={**base, "phone": "9500000020"}).status_code == 409
    assert other.post("/v1/auth/signup", json={**base, "email": "new@example.in"}).status_code == 409


def test_password_reset_by_email_or_phone(make):
    c = make()
    signup(c, "9500000003", "Mohan", email="mohan@example.in")
    c.post("/v1/auth/logout")
    # unknown accounts get the same reply, without a code
    r = c.post("/v1/auth/otp", json={"phone": "nobody@example.in", "purpose": "reset"}).json()
    assert r["sent"] and "dev_code" not in r
    # forgot password: a code sets a new password and logs out other phones
    other = make()
    other.post("/v1/auth/login", json={"login": "mohan@example.in", "password": PW})
    assert other.get("/v1/auth/me").status_code == 200
    new_pw = "brand-new-pass-7"
    assert c.post("/v1/auth/password/reset", json={"phone": "mohan@example.in", "code": "000000", "new": new_pw}).status_code == 401
    r = c.post("/v1/auth/password/reset", json={"phone": "mohan@example.in", "code": code(c, "mohan@example.in"), "new": new_pw})
    assert r.status_code == 200 and r.json()["name"] == "Mohan"
    assert other.get("/v1/auth/me").status_code == 401
    assert make().post("/v1/auth/login", json={"login": "9500000003", "password": new_pw}).status_code == 200


def test_google_signin_then_finish_registration(make, monkeypatch):
    claims = {"iss": "https://accounts.google.com", "sub": "g-123", "email": "neha@gmail.com", "email_verified": True, "name": "Neha G"}
    monkeypatch.setattr(routes_auth, "verify_google", lambda cred: claims)
    c = make()
    r = c.post("/v1/auth/google", json={"credential": "x" * 40}).json()
    assert r["status"] == "needs_signup" and r["email"] == "neha@gmail.com" and r["name"] == "Neha G"
    assert c.get("/v1/auth/me").status_code == 401  # not logged in until registration is finished
    ticket = r["ticket"]
    tampered = ticket[:-3] + ("aaa" if not ticket.endswith("aaa") else "bbb")
    body = {"role": "doctor", "phone": "9500000004", "name": "Dr Neha", "consent": True,
            "doctor": {"registration_no": "RJ-55", "facility": "PHC Kota", "specialty": "general"}}
    assert c.post("/v1/auth/signup", json={**body, "google_ticket": tampered}).status_code == 401  # ticket checked first
    me = c.post("/v1/auth/signup", json={**body, "google_ticket": ticket})  # no password or email needed after Google
    assert me.status_code == 201, me.text
    me = me.json()
    assert me["google"] is True and me["email"] == "neha@gmail.com" and me["verified"] is False  # doctors still need checks
    # next time Google logs straight in
    c2 = make()
    r = c2.post("/v1/auth/google", json={"credential": "x" * 40}).json()
    assert r["status"] == "logged_in" and r["me"]["phone"] == "9500000004"
    # an expired ticket is refused
    monkeypatch.setattr(google_signin, "TICKET_TTL", -1)
    old = google_signin.make_ticket(claims | {"sub": "g-999"})
    with pytest.raises(Exception):
        google_signin.read_ticket(old)


def test_google_is_off_without_a_client_id(make):
    assert make().post("/v1/auth/google", json={"credential": "x" * 40}).status_code == 404


def test_google_never_links_an_account_by_email_alone(make, monkeypatch):
    # Someone registers with an address they do not own; the owner's Google account must not open that account.
    signup(make(), "9500000031", "Stranger", email="owner@gmail.com")
    claims = {"iss": "https://accounts.google.com", "sub": "g-owner", "email": "owner@gmail.com", "email_verified": True}
    monkeypatch.setattr(routes_auth, "verify_google", lambda cred: claims)
    c = make()
    r = c.post("/v1/auth/google", json={"credential": "x" * 40})
    assert r.status_code == 409 and "email and password" in r.json()["detail"]
    assert c.get("/v1/auth/me").status_code == 401
    from app.models import User
    from sqlalchemy.orm import Session
    with Session(engine) as db:
        assert db.query(User).filter(User.phone == "9500000031").one().google_sub is None


def test_reset_codes_go_by_email_and_do_not_reveal_accounts(make, monkeypatch):
    from dataclasses import replace
    from app import otp

    for mod in (otp, routes_auth):  # settings are frozen: give both modules a copy that sends codes by email
        monkeypatch.setattr(mod, "settings", replace(settings, otp_channel="email"))
    sent: dict[str, str] = {}
    monkeypatch.setattr(otp, "_send", lambda target, email, code, purpose: sent.__setitem__(email, code))
    c = make()
    signup(c, "9500000032", "Asha", email="asha@example.in")
    mine = c.post("/v1/auth/otp", json={"phone": "9500000032", "purpose": "reset"})
    assert mine.json()["sent"] and "dev_code" not in mine.json() and sent["asha@example.in"]  # never echoed by email
    nobody = c.post("/v1/auth/otp", json={"phone": "9500000035", "purpose": "reset"})
    assert mine.status_code == nobody.status_code == 200 and set(mine.json()) == set(nobody.json())


def test_support_tickets_stats_tokens_and_saved_scans(make):
    pat, doc, anon = make(), make(), make()
    signup(pat, "9500000011", "Pooja")
    signup(doc, "9500000012", "Dr Ravi", role="doctor", lat=25.18, lng=75.83,
           doctor={"registration_no": "RJ-66", "facility": "CHC", "specialty": "general"})
    set_verified("9500000012", True)

    # support: anyone can write; admins answer; the user sees the reply
    assert anon.post("/v1/support", json={"name": "A", "contact": "x", "message": "short"}).status_code == 422
    t = pat.post("/v1/support", json={"name": "Pooja", "contact": "9500000011", "category": "booking",
                                       "message": "I cannot find a doctor near my village."}).json()
    assert t["status"] == "open"
    assert anon.post("/v1/support", json={"name": "Visitor", "contact": "v@example.in", "category": "other",
                                           "message": "Is this service free for patients?"}).status_code == 201
    assert pat.get("/v1/admin/support").status_code == 403
    os.environ["MM_ADMIN_PASSWORD"] = "ops-key-Zx91-long"
    create_admin("9500000099", "Admin")
    adm = make()
    assert adm.post("/v1/auth/login", json={"phone": "9500000099", "password": "ops-key-Zx91-long"}).status_code == 200
    assert len(adm.get("/v1/admin/support").json()) >= 2
    r = adm.post(f"/v1/admin/support/{t['id']}", json={"reply": "Please search with your pincode.", "status": "answered"})
    assert r.status_code == 200
    mine = pat.get("/v1/support/mine").json()
    assert mine[0]["reply"] == "Please search with your pincode." and mine[0]["status"] == "answered"

    # stats: real numbers, demo accounts excluded
    s = anon.get("/v1/stats").json()
    assert s["doctors"] >= 1 and s["patients"] >= 1 and "consultations" in s

    # queue tokens: 1, 2 for the same doctor and day
    day = (datetime.now(IST) + timedelta(days=2)).date().isoformat()
    slots = anon.get(f"/v1/doctors/{doc.get('/v1/auth/me').json()['id']}/slots", params={"date": day}).json()
    starts = [s["start_at"] if isinstance(s, dict) else s for s in (slots["slots"] if isinstance(slots, dict) else slots)][:2]
    did = doc.get("/v1/auth/me").json()["id"]
    toks = []
    for st in starts:
        a = pat.post("/v1/appointments", json={"doctor_id": did, "start_at": st, "patient_name": "Pooja", "consent": True})
        assert a.status_code == 201, a.text
        toks.append(a.json()["token_no"])
    assert toks == [1, 2]
    first = pat.get("/v1/appointments").json()
    first = next(a for a in first if a["token_no"] == 1)

    # one active booking per slot; a cancelled visit frees its slot for someone else
    other = make()
    signup(other, "9500000013", "Meena")
    dup = other.post("/v1/appointments", json={"doctor_id": did, "start_at": starts[0], "patient_name": "Meena", "consent": True})
    assert dup.status_code == 409
    assert doc.post(f"/v1/appointments/{first['id']}/status", json={"status": "cancelled"}).status_code == 200
    free = anon.get(f"/v1/doctors/{did}/slots", params={"date": day}).json()
    free = [s["start_at"] if isinstance(s, dict) else s for s in (free["slots"] if isinstance(free, dict) else free)]
    assert starts[0] in free
    again = other.post("/v1/appointments", json={"doctor_id": did, "start_at": starts[0], "patient_name": "Meena", "consent": True})
    assert again.status_code == 201, again.text
    assert again.json()["token_no"] == 3  # tokens keep counting for the day

    # saved scans: list and delete (the patient's own health record)
    b = io.BytesIO()
    Image.new("RGB", (64, 64), (180, 120, 100)).save(b, "PNG")
    meta = {"outcome": "monitor", "top_class": "bkl", "probabilities": {"bkl": 0.6}, "spot_name": "Left arm"}
    s1 = pat.post("/v1/scans", files={"file": ("a.png", b.getvalue(), "image/png")}, data={"meta": json.dumps(meta)}).json()
    assert [x["id"] for x in pat.get("/v1/scans").json()] == [s1["id"]]
    assert doc.delete(f"/v1/scans/{s1['id']}").status_code == 403
    assert pat.delete(f"/v1/scans/{s1['id']}").status_code == 200
    assert pat.get("/v1/scans").json() == []
