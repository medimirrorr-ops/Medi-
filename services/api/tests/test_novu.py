"""Novu: events go out only after a commit, never after a rollback, carry no phone number, and the inbox
config with its HMAC appears on /me only when Novu is set up."""
import dataclasses
import hashlib
import hmac

import pytest

from app import novu
from app.common import notify
from app.db import SessionLocal
from tests.test_platform import make, signup  # noqa: F401  (fixture)


class Now:  # run the background send right away
    def submit(self, fn, *a):
        fn(*a)


@pytest.fixture
def novu_on(monkeypatch):
    s = dataclasses.replace(novu.settings, novu_secret_key="sk-test", novu_app_id="app-test", novu_send_email=True)
    monkeypatch.setattr(novu, "settings", s)
    monkeypatch.setattr(novu, "_pool", Now())
    sent = []

    class R:
        status_code = 201

    def post(url, json, headers, timeout):
        sent.append((url, json, headers))
        return R()

    monkeypatch.setattr(novu.requests, "post", post)
    return sent


def test_off_by_default(make):
    c = make()
    me = signup(c, "patient", "9811100001", "Asha Devi")
    assert c.get("/v1/auth/me").json()["novu"] is None
    assert novu.enabled() is False
    assert me


def test_sends_after_commit_only(make, novu_on):
    c = make()
    signup(c, "patient", "9811100002", "Ravi Kumar", email="ravi@example.com")
    me = c.get("/v1/auth/me").json()
    cfg = me["novu"]
    assert cfg["app_id"] == "app-test" and cfg["subscriber_id"] == me["id"]
    assert cfg["hash"] == hmac.new(b"sk-test", me["id"].encode(), hashlib.sha256).hexdigest()

    novu_on.clear()
    with SessionLocal() as db:
        notify(db, me["id"], "message", "/patient/visits/x", sender="Dr. Mehta")
        db.rollback()
    assert novu_on == []

    with SessionLocal() as db:
        notify(db, me["id"], "message", "/patient/visits/x", sender="Dr. Mehta")
        assert novu_on == []  # not before the commit
        db.commit()
    assert len(novu_on) == 1
    url, evt, headers = novu_on[0]
    assert url.endswith("/v1/events/trigger") and headers["Authorization"] == "ApiKey sk-test"
    assert evt["name"] == "medimirror-notice"
    assert evt["to"]["subscriberId"] == me["id"] and evt["to"]["firstName"] == "Ravi"
    assert evt["to"]["email"] == "ravi@example.com"
    assert "phone" not in evt["to"] and "9811100002" not in str(evt)
    assert evt["payload"]["kind"] == "message" and evt["payload"]["url"].endswith("/patient/visits/x")
    assert evt["payload"]["data"] == {"sender": "Dr. Mehta"}


def test_novu_down_never_breaks(make, novu_on, monkeypatch):
    def boom(*a, **k):
        raise novu.requests.ConnectionError("down")

    monkeypatch.setattr(novu.requests, "post", boom)
    c = make()
    me = signup(c, "patient", "9811100003", "Meena")
    with SessionLocal() as db:
        notify(db, me["id"], "message", "/patient", sender="x")
        db.commit()  # no exception
