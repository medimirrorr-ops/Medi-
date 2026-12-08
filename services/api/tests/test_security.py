"""Security, privacy (DPDP Act 2023) and new care features: lockout, sessions, export/delete, admin verification,
chat, reviews, video visits, encrypted uploads, CSRF origin check, proxy-aware client IP, assistant fallback."""
import io
import json
import os
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from starlette.requests import Request

from app import common
from app.cli import create_admin, set_verified
from app.config import settings
from app.main import app, engine

IST = timezone(timedelta(hours=5, minutes=30))
PW = "secret-pass-1"
HERE = {"lat": 25.18, "lng": 75.83}  # Kota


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


def signup(c, role, phone, name, **extra):
    body = {"role": role, "phone": phone, "password": PW, "name": name, "consent": True, **HERE, **extra}
    body.setdefault("email", "u" + "".join(ch for ch in phone if ch.isdigit())[-10:] + "@test.in")  # log-in is by email + password
    r = c.post("/v1/auth/signup", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def jpeg_with_gps() -> bytes:
    img = Image.new("RGB", (40, 40), (200, 150, 120))
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # Make
    exif[0x8825] = {1: "N", 2: (25.0, 10.0, 0.0)}  # GPS IFD
    b = io.BytesIO()
    img.save(b, "JPEG", exif=exif)
    return b.getvalue()


def test_signup_needs_consent_and_a_good_password(make):
    c = make()
    base = {"role": "patient", "phone": "9700000001", "name": "Asha", "otp": "000000", **HERE}
    assert c.post("/v1/auth/signup", json={**base, "password": PW}).status_code == 422  # no consent
    assert c.post("/v1/auth/signup", json={**base, "password": "password", "consent": True}).status_code == 422  # common
    assert c.post("/v1/auth/signup", json={**base, "password": "9700000001", "consent": True}).status_code == 422  # = phone
    me = signup(c, "patient", "9700000001", "Asha")
    assert me["consent_version"] and me["needs_consent"] is False


def test_login_lockout(make):
    c = make()
    signup(c, "patient", "9700000002", "Bhanu")
    other = make()
    for _ in range(settings.login_max_attempts):
        assert other.post("/v1/auth/login", json={"phone": "9700000002", "password": "wrong-one"}).status_code == 401
    # Locked now: even the right password is refused until the lock ends
    assert other.post("/v1/auth/login", json={"phone": "9700000002", "password": PW}).status_code == 429
    # Unknown numbers answer exactly like wrong passwords
    r = other.post("/v1/auth/login", json={"phone": "9700009999", "password": PW})
    assert r.status_code == 401 and r.json()["detail"] == other.post(
        "/v1/auth/login", json={"phone": "9700000001", "password": "nope-nope"}).json()["detail"]


def test_password_change_and_logout_everywhere(make):
    a, b = make(), make()
    signup(a, "patient", "9700000003", "Chetan")
    assert b.post("/v1/auth/login", json={"phone": "9700000003", "password": PW}).status_code == 200
    assert a.post("/v1/auth/password", json={"current": "wrong-pass", "new": "new-pass-456"}).status_code == 403
    assert a.post("/v1/auth/password", json={"current": PW, "new": "new-pass-456"}).status_code == 200
    # The other phone's session ended; this one got a fresh cookie
    assert b.get("/v1/auth/me").status_code == 401
    assert a.get("/v1/auth/me").status_code == 200
    assert a.post("/v1/auth/logout-all").status_code == 200
    assert a.get("/v1/auth/me").status_code == 401


def test_export_and_delete_account(make):
    c = make()
    signup(c, "patient", "9700000004", "Deepa", address="House 4, Kota")
    r = c.post("/v1/scans", files={"file": ("s.jpg", jpeg_with_gps(), "image/jpeg")},
               data={"meta": json.dumps({"outcome": "monitor", "top_class": "nv", "probabilities": {"nv": 0.7}})})
    assert r.status_code == 201, r.text
    assert c.post("/v1/support", json={"name": "Deepa", "contact": "9700000004", "message": "My booking did not show up."}).status_code == 201
    data = c.get("/v1/auth/export").json()
    assert data["account"]["phone"] == "9700000004" and len(data["shared_scans"]) == 1
    assert [t["message"] for t in data["support_tickets"]] == ["My booking did not show up."]
    assert c.request("DELETE", "/v1/auth/me", json={"password": "wrong-pass"}).status_code == 403
    assert c.request("DELETE", "/v1/auth/me", json={"password": PW}).status_code == 200
    assert c.get("/v1/auth/me").status_code == 401
    from app.models import SupportTicket
    from sqlalchemy.orm import Session
    with Session(engine) as db:
        assert db.query(SupportTicket).filter(SupportTicket.contact == "9700000004").count() == 0  # erased with the account
    assert make().post("/v1/auth/login", json={"phone": "9700000004", "password": PW}).status_code == 401
    # The number is free again
    signup(make(), "patient", "9700000004", "Deepa Again")


def test_uploads_are_encrypted_and_stripped(make, monkeypatch, tmp_path):
    key = os.urandom(32)
    import base64
    monkeypatch.setattr(common.settings.__class__, "file_key", property(lambda self: key))
    c = make()
    signup(c, "patient", "9700000005", "Esha")
    r = c.post("/v1/scans", files={"file": ("s.jpg", jpeg_with_gps(), "image/jpeg")},
               data={"meta": json.dumps({"outcome": "monitor", "top_class": "nv", "probabilities": {"nv": 0.7}})})
    assert r.status_code == 201, r.text
    stored = [p for p in common.UPLOAD_DIR.rglob("*") if p.is_file()]
    newest = max(stored, key=lambda p: p.stat().st_mtime)
    raw = newest.read_bytes()
    assert raw.startswith(b"MMENC1\n") and b"PhoneMaker" not in raw  # sealed on disk
    img = c.get(f"/v1/scans/{r.json()['id']}/image")
    assert img.status_code == 200 and "no-store" in img.headers["cache-control"]
    assert b"PhoneMaker" not in img.content and Image.open(io.BytesIO(img.content)).getexif().get(0x8825) is None
    # Not an image: refused even with an image name
    bad = c.post("/v1/scans", files={"file": ("x.jpg", b"RIFF\x00\x00\x00\x00WAVEfmt ", "image/jpeg")},
                 data={"meta": json.dumps({"outcome": "monitor", "top_class": "nv", "probabilities": {}})})
    assert bad.status_code in (400, 415), bad.text
    assert base64  # keep import used


def test_admin_verification_video_chat_review(make):
    admin, doc, pat, nobody = make(), make(), make(), make()  # (clients first: their startup creates the tables)
    os.environ["MM_ADMIN_PASSWORD"] = "admin-pass-2026!"
    create_admin("9700000010", "Admin One")
    assert admin.post("/v1/auth/login", json={"phone": "9700000010", "password": "admin-pass-2026!"}).status_code == 200
    signup(doc, "doctor", "9700000011", "Dr Farah", doctor={"registration_no": "RJ-777", "facility": "CHC", "specialty": "general"})
    signup(pat, "patient", "9700000012", "Gopal")
    assert pat.get("/v1/admin/stats").status_code == 403
    assert nobody.get("/v1/admin/applicants").status_code == 401
    apps = admin.get("/v1/admin/applicants").json()
    doc_app = next(a for a in apps if a["phone"] == "9700000011")
    assert doc_app["details"]["registration_no"] == "RJ-777" and "NMC" in doc_app["check"]
    assert admin.post(f"/v1/admin/users/{doc_app['id']}/verify", json={"approve": False}).status_code == 422  # reason needed
    assert admin.post(f"/v1/admin/users/{doc_app['id']}/verify", json={"approve": True}).json()["verified"] is True
    assert any(e["action"] == "verify" for e in admin.get("/v1/admin/audit").json())

    did = pat.get("/v1/doctors", params={"q": "Farah"}).json()[0]
    assert did["registration_no"] == "RJ-777"
    day = (datetime.now(IST) + timedelta(days=1)).date().isoformat()
    slot = pat.get(f"/v1/doctors/{did['id']}/slots", params={"date": day}).json()[0]
    body = {"doctor_id": did["id"], "start_at": slot, "patient_name": "Gopal", "mode": "video"}
    assert pat.post("/v1/appointments", json=body).status_code == 422  # teleconsultation consent required
    appt = pat.post("/v1/appointments", json={**body, "consent": True}).json()
    assert appt["mode"] == "video" and appt["video_url"] is None  # no room before the doctor confirms
    doc.post(f"/v1/appointments/{appt['id']}/status", json={"status": "confirmed"})
    url = pat.get(f"/v1/appointments/{appt['id']}").json()["video_url"]
    assert url and url.startswith(settings.video_base_url) and len(url.split("/MediMirror-", 1)[1]) >= 20  # the random part may itself contain "-"

    assert pat.post(f"/v1/appointments/{appt['id']}/messages", json={"body": "Namaste doctor"}).status_code == 201
    assert doc.get(f"/v1/appointments/{appt['id']}/messages").json()[0]["body"] == "Namaste doctor"
    assert nobody.get(f"/v1/appointments/{appt['id']}/messages").status_code == 401
    assert pat.post(f"/v1/appointments/{appt['id']}/review", json={"stars": 5}).status_code == 409  # not completed
    doc.post(f"/v1/appointments/{appt['id']}/status", json={"status": "completed"})
    assert pat.post(f"/v1/appointments/{appt['id']}/review", json={"stars": 4, "text": "Kind"}).status_code == 201
    listed = pat.get("/v1/doctors", params={"q": "Farah"}).json()[0]
    assert listed["rating"] == 4 and listed["reviews"] == 1

    assert admin.post(f"/v1/admin/users/{doc_app['id']}/suspend").status_code == 200
    assert doc.get("/v1/auth/me").status_code == 401


def test_cross_site_requests_are_refused(make):
    c = make()
    r = c.post("/v1/auth/login", json={"phone": "9700000001", "password": PW}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    ok = c.post("/v1/auth/login", json={"phone": "9700000001", "password": PW}, headers={"Origin": "http://localhost:3000"})
    assert ok.status_code == 200
    h = c.get("/v1/auth/me").headers
    assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY" and h["cache-control"] == "no-store"


def _req(peer: str, xff: str = "") -> Request:
    headers = [(b"x-forwarded-for", xff.encode())] if xff else []
    return Request({"type": "http", "client": (peer, 1), "headers": headers, "method": "GET", "path": "/"})


def test_client_ip_trusts_only_known_proxies():
    assert common.client_ip(_req("127.0.0.1", "1.2.3.4")) == "1.2.3.4"
    assert common.client_ip(_req("127.0.0.1", "9.9.9.9, 1.2.3.4")) == "1.2.3.4"  # rightmost untrusted hop
    assert common.client_ip(_req("5.6.7.8", "1.2.3.4")) == "5.6.7.8"  # spoofed header from a stranger is ignored


def test_assistant_without_ai_key_returns_help_topics(make):
    c = make()
    assert c.get("/v1/assistant").json()["ai"] is False
    r = c.post("/v1/assistant", json={"message": "How do I book a doctor?", "lang": "hi"}).json()
    assert r == {"answer": None, "source": "help", "topic": "book", "emergency": False, "doctors": [], "conditions": []}
    r = c.post("/v1/assistant", json={"message": "मेरे पापा को सांस नहीं आ रही", "lang": "hi"}).json()
    assert r["emergency"] is True and r["topic"] == "emergency"
    assert c.post("/v1/assistant", json={"message": "hi", "lang": "xx"}).status_code == 422
    assert c.post("/v1/assistant", json={"message": "x" * 1001}).status_code == 422


def test_assistant_ai_request_shape(monkeypatch):
    """No network: a fake client records the request the app would send."""
    from types import SimpleNamespace

    from app import routes_assistant as ra

    sent = {}

    def create(**kw):
        sent.update(kw)
        stop = "refusal" if "REFUSE" in kw["messages"][-2]["content"] else "end_turn"
        return SimpleNamespace(stop_reason=stop, content=[SimpleNamespace(type="text", text="डॉक्टर बुक करने के लिए /doctors खोलें।")])

    fake = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=create)))
    monkeypatch.setattr(ra, "client", lambda: fake)
    body = ra.AskIn(message="doctor kaise book karu?", lang="raj", page="/patient",
                    history=[ra.Turn(role="assistant", content="hello"), ra.Turn(role="user", content="namaste"),
                             ra.Turn(role="assistant", content="Ram Ram sa")])
    assert ra.ask_ai(body).startswith("डॉक्टर")
    msgs = sent["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "system"]  # leading assistant turn dropped
    assert "Rajasthani" in msgs[-1]["content"] and "/patient" in msgs[-1]["content"]
    assert sent["system"][0]["cache_control"] == {"type": "ephemeral"} and sent["model"] == settings.assistant_model
    assert ra.ask_ai(ra.AskIn(message="REFUSE")) is None  # refusals fall back to help topics
    weird = ra._messages(ra.AskIn(message="x", page="javascript:alert(1)"))
    assert "page /." in weird[-1]["content"]


def test_saved_checks_are_per_patient_small_and_editable(make):
    from app import common
    from app.models import SharedScan
    from sqlalchemy.orm import Session
    a, b = make(), make()
    me = signup(a, "patient", "9700000021", "Rekha")
    signup(b, "patient", "9700000022", "Mohan")
    big = io.BytesIO()
    Image.new("RGB", (4000, 3000), (180, 120, 100)).save(big, "JPEG", quality=70)
    r = a.post("/v1/scans", files={"file": ("s.jpg", big.getvalue(), "image/jpeg")},
               data={"meta": json.dumps({"outcome": "monitor", "top_class": "nv", "probabilities": {"nv": 0.7}, "spot_name": "Arm"})})
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    with Session(engine) as db:
        path = db.get(SharedScan, sid).image_path
    assert path.startswith(f"scans/{me['id']}/")  # each patient's photos in their own folder
    stored = Image.open(io.BytesIO(common.read_upload(path)))
    assert max(stored.size) == 2000  # no 12-megapixel copies kept
    # rename and add a note; nobody else can
    assert b.patch(f"/v1/scans/{sid}", json={"note": "x"}).status_code in (403, 404)
    out = a.patch(f"/v1/scans/{sid}", json={"spot_name": "Left forearm", "note": "Itches at night"}).json()
    assert out["spot_name"] == "Left forearm" and out["note"] == "Itches at night" and out["outcome"] == "monitor"
    assert [s["id"] for s in b.get("/v1/scans").json()] == []  # another patient's list is their own
    assert b.get(f"/v1/scans/{sid}/image").status_code == 404
    assert a.delete(f"/v1/scans/{sid}").status_code == 200
    assert a.get("/v1/scans").json() == []
