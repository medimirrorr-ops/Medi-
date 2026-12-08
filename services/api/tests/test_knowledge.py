"""Skin knowledge base (plan v7 phase 2) and Sahayak's use of it (phase 3)."""
import json
import re

import pytest
from fastapi.testclient import TestClient

from app import knowledge
from app.main import app
from app.routes_assistant import _messages, AskIn

DATA = json.loads(knowledge.PATH.read_text(encoding="utf-8"))
ENTRIES = DATA["conditions"]
PICS = {"ring", "plaque", "blisters", "bumps", "target", "welts", "light", "dark_patch", "spot", "lump", "wound", "redness", "hair", "nail"}

# Medicine and remedy names must never appear: the entries give general information, never treatment.
BANNED = re.compile(
    r"clotrimazole|miconazole|ketoconazole|terbinafine|fluconazole|itraconazole|griseofulvin|permethrin|ivermectin|"
    r"benzyl benzoate|aciclovir|acyclovir|valaciclovir|hydrocortisone|betamethasone|clobetasol|mometasone|"
    r"tretinoin|isotretinoin|adapalene|benzoyl|doxycycline|minocycline|penicillin|flucloxacillin|antihistamine|cetirizine|"
    r"calamine|methotrexate|hydroquinone|minoxidil|\bmg\b|\bdose\b|tablet|ointment of|neem|haldi|turmeric|toothpaste|"
    r"गोली|खुराक|हल्दी|नीम|टूथपेस्ट",
    re.I,
)


def test_entries_are_complete_and_consistent():
    ids = [c["id"] for c in ENTRIES]
    assert len(ids) == len(set(ids)) >= 40
    assert DATA["reviewed"] is False  # flip only after a doctor has read every entry
    for c in ENTRIES:
        assert c["urgency"] in {"emergency", "soon", "doctor", "watch"}, c["id"]
        assert c["contagious"] in {"yes", "no", "sometimes"}, c["id"]
        assert c["pic"] in PICS, c["id"]
        assert c["names_en"] and c["names_hi"], c["id"]
        assert any(re.search(r"[ऀ-ॿ]", n) for n in c["names_hi"]), c["id"]
        for lang in ("en", "hi"):
            for k in ("what", "looks", "when"):
                assert len(c[lang][k]) > 15, (c["id"], lang, k)
            assert "tips" in c[lang]
        assert all(a in ids and a != c["id"] for a in c["look_alikes"]), c["id"]
        assert re.match(r"ch\. \d+, pp?\. \d", c["source"]), c["id"]


def test_no_medicine_names_doses_or_home_remedies():
    for c in ENTRIES:
        text = json.dumps(c, ensure_ascii=False)
        assert not BANNED.search(text), (c["id"], BANNED.search(text).group(0))


def test_emergency_entries_say_108():
    for c in ENTRIES:
        if c["urgency"] == "emergency":
            assert "108" in c["en"]["when"] and "108" in c["hi"]["when"], c["id"]


@pytest.mark.parametrize(
    "q,want",
    [
        ("I have a red itchy ring on my arm", "ringworm_body"),
        ("मेरे हाथ पर दाद हो गया है", "ringworm_body"),
        ("meri skin pe daad hai", "ringworm_body"),
        ("whole family itching at night", "scabies"),
        ("सफेद दाग", "vitiligo"),
        ("सफ़ेद दाग", "vitiligo"),
        ("my child has itchy scalp with nits", "head_lice"),
        ("मेरा तिल बदल रहा है और खून आता है", "melanoma"),
        ("पैर में घाव भर नहीं रहा, डायबिटीज़ है", "diabetic_foot"),
        ("skin peeling with fever after new medicine", "drug_rash_severe"),
        ("घमौरियां", "prickly_heat"),
        ("बाल झड़ रहे हैं", "hair_loss_pattern"),
        ("numb pale patch on back", "leprosy"),
        ("hives after eating prawns", "urticaria"),
    ],
)
def test_search_finds_the_entry(q, want):
    assert want in [e.id for e in knowledge.search(q)]


@pytest.mark.parametrize("q", ["how do I book a doctor", "is my data private", "मेरे दादा जी को खुजली है", "itchy skin", "rash", "headache", "fever and cough"])
def test_search_stays_quiet_without_real_evidence(q):
    assert knowledge.search(q) == []


def test_card_language():
    e = knowledge.search("दाद")[0]
    hi, ta, en = knowledge.card(e, "hi"), knowledge.card(e, "ta"), knowledge.card(e, "en")
    assert hi["lang"] == "hi" and re.search(r"[ऀ-ॿ]", hi["name"]) and hi["what"] == e.hi["what"]
    assert ta["lang"] == en["lang"] == "en" and en["name"] == "Ringworm"
    assert "Roxburgh" in en["source"] and "ch. 4" in en["source"]


def test_reference_notes_go_to_the_ai_as_general_information():
    notes = knowledge.search("whole family itching at night")
    msgs = _messages(AskIn(message="whole family itching at night", lang="ta"), None, notes)
    sys = msgs[-1]
    assert sys["role"] == "system" and "Reply in Tamil" in sys["content"]
    assert "Reference notes" in sys["content"] and "never a diagnosis" in sys["content"] and "scabies" in sys["content"]
    plain = _messages(AskIn(message="how do I install"), None, [])
    assert "Reference notes" not in plain[-1]["content"]


def test_endpoint_returns_cards_without_ai():
    with TestClient(app) as c:
        r = c.post("/v1/assistant", json={"message": "मेरे हाथ पर दाद हो गया है", "lang": "hi"}).json()
        assert r["source"] == "help" and r["answer"] is None and r["topic"] == "skin_info" and r["emergency"] is False
        assert r["conditions"][0]["id"] == "ringworm_body" and r["conditions"][0]["lang"] == "hi"

        r = c.post("/v1/assistant", json={"message": "skin peeling and mouth sores with fever after a new medicine", "lang": "en"}).json()
        assert r["emergency"] is True and r["conditions"][0]["urgency"] == "emergency"

        r = c.post("/v1/assistant", json={"message": "How do I book a doctor?", "lang": "en"}).json()
        assert r["topic"] == "book" and r["conditions"] == []
