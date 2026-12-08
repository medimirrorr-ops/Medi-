"""Sahayak: the in-app helper. Answers questions about using MediMirror, in the user's language.

- With ANTHROPIC_API_KEY set, answers come from Claude (model ASSISTANT_MODEL). Without it, or when the AI
  service fails, the endpoint returns a help topic instead and the web app shows that topic's answer from its
  own translated text. The app never invents an answer.
- Safety: Sahayak explains the app and general first steps. It never diagnoses, never names a medicine or dose,
  and never says a spot is safe. Emergencies always point to 108 / 112, also when the AI is down.
- Skin questions: `knowledge.search` finds matching entries in the skin knowledge base (our own short summaries of a
  dermatology textbook, not yet reviewed by a doctor). They go to the AI as reference notes and to the app as cards,
  always as general information next to "a doctor must check it", never as "you have this".
- Privacy: no account details are sent to the AI service, and message text is not stored or logged.
"""
from __future__ import annotations

import logging
import re
import time
from collections import defaultdict
from typing import Literal

import anthropic
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .common import client_ip, strict_rate_limit
from . import knowledge
from .config import settings
from .db import get_db
from .models import User
from .routes_care import list_doctors
from .security import optional_user

log = logging.getLogger("medimirror.assistant")
router = APIRouter(prefix="/v1/assistant", tags=["assistant"])

LANGS = {
    "en": "English", "hi": "Hindi (हिन्दी)", "raj": "Rajasthani (राजस्थानी, Devanagari script)",
    "pa": "Punjabi (ਪੰਜਾਬੀ, Gurmukhi script)", "gu": "Gujarati (ગુજરાતી)", "mr": "Marathi (मराठी)",
    "bn": "Bengali (বাংলা)", "ta": "Tamil (தமிழ்)", "te": "Telugu (తెలుగు)", "kn": "Kannada (ಕನ್ನಡ)",
    "ml": "Malayalam (മലയാളം)", "or": "Odia (ଓଡ଼ିଆ)", "as": "Assamese (অসমীয়া)", "ur": "Urdu (اردو)",
    "bho": "Bhojpuri (भोजपुरी, Devanagari script)",
}

# Fixed, so the API can cache it. Per-request details (language, page) go in a later system message.
SYSTEM = """You are Sahayak, the helper inside MediMirror, a free web app for people in rural India.
Your job: help people use the app, in simple words a person with little schooling understands.

What MediMirror does:
- Skin check (/app): the person photographs a skin spot or mole. A model on their own phone gives pre-screening guidance
  with one of these outcomes: "see a doctor soon", "see a doctor", "keep watching", or "can't tell, retake the photo".
  The photo stays on the phone unless they agree to send it. It is not a diagnosis. They can track a spot over time.
- Patients (/patient): find nearby verified doctors (/doctors), book in-person or video visits, chat with the doctor
  about a booked visit, get prescriptions, rate a finished visit.
- After a visit the doctor writes a prescription in the app. It goes automatically to medical shops nearby
  (5 km, then 10, then 20). Shops tick which medicines they have. The patient picks a shop, then collects
  the medicines or asks for home delivery.
- Delivery partners (/partner) are local people who earn money delivering medicines. They see the address only after
  accepting a job and never see which medicines are inside.
- Doctors (/doctor), medical shops (/shop) and delivery partners sign up at /signup and are verified first
  (doctor registration with the NMC or State Medical Council, shop drug licence, partner photo ID).
- Every page can be read aloud: the "Listen" button at the top. The app works in 15 Indian languages
  (language menu at the top) and can be installed like an app ("Install app" in the browser menu).
- Account and privacy (/profile): change password, log out everywhere, download your data, delete your account.
  Questions or complaints about data go to the grievance officer (/grievance). Policies: /privacy, /terms.

Rules you must always follow:
1. Never diagnose. Never say a spot, symptom or person is safe, benign, normal or cancer-free. Never guess what a
   spot is. For any worry about health, say a doctor must check it, and show how to book one in the app.
2. Never name a medicine, dose or home remedy, and never tell anyone to stop or change a medicine. Send them to
   their doctor or pharmacist.
3. Emergency signs (heavy bleeding, chest pain, trouble breathing, fainting, seizure, severe burn, poisoning,
   snake bite, suicidal thoughts, serious injury): first tell them to call 108 (ambulance) or 112 (emergency)
   right now. For suicidal thoughts also give Tele-MANAS 14416. Keep it short.
4. Do not ask for or repeat personal details (full name, phone, address, Aadhaar, ABHA number). If they share
   some, do not repeat them back.
5. Only talk about MediMirror, using it, general health-service guidance, and general information about common skin
   problems from the reference notes (rule 9). For other topics, say kindly that you can only help with MediMirror.
6. If you do not know how something works in the app, say so. Do not invent features, prices or phone numbers.
7. Answer in at most 5 short sentences or a short numbered list of steps. Plain text, no markdown tables or headings.
   When a page helps, mention its path, for example /doctors.
8. Reply in the language named in the latest system message, in that language's own script, even if the user
   writes in another language or in Latin letters.
9. Sometimes the latest system message has "Reference notes" about skin problems, from a short summary of the textbook
   Roxburgh's Common Skin Diseases. You may use only those notes to say, in general terms, what such a problem usually
   is, how it usually looks and when a doctor should see it. Never say or hint that the person has it: say "this kind
   of problem" or "a doctor can tell what it is". Give the "when to see a doctor" advice from the notes. If the notes
   say emergency, tell them to call 108 or 112 now. Never add medicines, creams by name, doses or home remedies, even
   if the person asks. The app shows the notes as cards with a drawing below your answer, so keep your answer short."""

# Keyword topics: the offline answer when there is no AI, and the emergency flag that the app always shows.
TOPICS: list[tuple[str, tuple[str, ...]]] = [
    ("emergency", ("emergency", "ambulance", "bleeding a lot", "heavy bleeding", "chest pain", "can't breathe", "cannot breathe",
                   "breathing problem", "unconscious", "fainted", "seizure", "snake", "poison", "suicide", "kill myself",
                   "108", "112", "आपातकाल", "एम्बुलेंस", "एंबुलेंस", "सांस", "बेहोश", "ज़हर", "जहर", "साँप", "सांप", "आत्महत्या")),
    ("book", ("book", "appointment", "visit", "doctor", "consult", "video", "डॉक्टर", "डाक्टर", "अपॉइंटमेंट", "बुक", "दिखाना")),
    ("prescription", ("prescription", "rx", "पर्चा", "पर्ची", "प्रिस्क्रिप्शन")),
    ("medicines", ("medicine", "shop", "pharmacy", "chemist", "दवा", "दवाई", "मेडिकल", "केमिस्ट")),
    ("delivery", ("deliver", "delivery", "partner", "earn", "job", "डिलीवरी", "कमाई", "नौकरी")),
    ("skin_check", ("skin", "mole", "spot", "photo", "scan", "camera", "त्वचा", "मस्सा", "तिल", "दाग", "फोटो", "स्किन")),
    ("privacy", ("privacy", "data", "delete", "consent", "grievance", "डेटा", "गोपनीयता", "शिकायत")),
    ("account", ("login", "log in", "sign up", "signup", "password", "account", "लॉगिन", "पासवर्ड", "खाता", "अकाउंट")),
    ("language", ("language", "listen", "audio", "voice", "read aloud", "भाषा", "सुनें", "आवाज")),
    ("install", ("install", "download", "home screen", "इंस्टॉल", "डाउनलोड")),
]


def topic_of(text: str) -> str:
    t = text.lower()
    for name, words in TOPICS:
        if any(w in t for w in words):
            return name
    return "general"


def is_emergency(text: str) -> bool:
    return topic_of(text) == "emergency"


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=1500)


class AskIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    lang: str = Field(default="en", max_length=8)
    page: str = Field(default="/", max_length=120)
    history: list[Turn] = Field(default_factory=list, max_length=12)


class NearDoctor(BaseModel):
    id: str
    name: str
    facility: str
    city: str
    specialty: str
    distance_km: float


class ConditionCard(BaseModel):
    id: str
    urgency: Literal["emergency", "soon", "doctor", "watch"]
    contagious: str
    pic: str
    lang: Literal["en", "hi"]
    name: str
    what: str
    looks: str
    when: str
    tips: str
    source: str


class AskOut(BaseModel):
    answer: str | None  # None: show the translated help text for `topic`
    source: Literal["ai", "help"]
    topic: str
    emergency: bool
    doctors: list[NearDoctor] = []  # nearest verified doctors, when the question is about seeing a doctor
    conditions: list[ConditionCard] = []  # matching skin knowledge-base entries, general information only


def nearest_doctors(db: Session, user: User | None, n: int = 3) -> list[NearDoctor]:
    """The signed-in person's nearest verified MediMirror doctors, from their saved location (never a guess)."""
    if user is None or user.lat is None or user.lng is None:
        return []
    docs = [d for d in list_doctors(lat=user.lat, lng=user.lng, limit=200, db=db) if d["distance_km"] is not None]
    docs.sort(key=lambda d: d["distance_km"])
    return [NearDoctor(id=d["id"], name=d["name"], facility=d["facility"], city=d["city"] or "", specialty=d["specialty"], distance_km=d["distance_km"]) for d in docs[:n]]


# Per-IP daily cap on AI calls (in memory; the minute limit is strict_rate_limit).
_daily: dict[str, tuple[int, int]] = defaultdict(lambda: (0, 0))


def _daily_ok(ip: str) -> bool:
    day = int(time.time() // 86400)
    d, n = _daily[ip]
    if d != day:
        d, n = day, 0
    if n >= settings.assistant_daily_limit:
        return False
    _daily[ip] = (d, n + 1)
    return True


_client: anthropic.Anthropic | None = None


def client() -> anthropic.Anthropic | None:
    global _client
    if not settings.anthropic_api_key:
        return None
    if _client is None:
        _client = anthropic.Anthropic(api_key=settings.anthropic_api_key, timeout=30.0, max_retries=2)
    return _client


def _messages(body: AskIn, near: list[NearDoctor] | None = None, notes: list[knowledge.Entry] | None = None) -> list[dict]:
    """Recent history (must start with the user and alternate), the new question, then the per-request system note."""
    msgs: list[dict] = []
    for turn in body.history[-8:]:
        if not msgs and turn.role != "user":
            continue
        if msgs and msgs[-1]["role"] == turn.role:
            msgs[-1]["content"] += "\n" + turn.content
        else:
            msgs.append({"role": turn.role, "content": turn.content})
    if msgs and msgs[-1]["role"] == "user":
        msgs[-1]["content"] += "\n" + body.message
    else:
        msgs.append({"role": "user", "content": body.message})
    lang = LANGS.get(body.lang, LANGS["en"])
    page = body.page if re.fullmatch(r"/[\w\-/\[\]]*", body.page) else "/"
    note = f"Reply in {lang}. The user is on the page {page}."
    if near:
        # Real rows from the MediMirror database (verified doctors, distance from the user's saved location)
        rows = "; ".join(f"{d.name}, {d.facility}, {d.city} ({d.distance_km:g} km, {d.specialty})" for d in near)
        note += f" Nearest verified MediMirror doctors to this user: {rows}. The app shows them below your answer with a Book button; mention them only if helpful."
    if notes:
        note += " Reference notes (general information, not reviewed by a doctor; never a diagnosis): " + knowledge.reference_note(notes)
    msgs.append({"role": "system", "content": note})
    return msgs


def ask_ai(body: AskIn, near: list[NearDoctor] | None = None, notes: list[knowledge.Entry] | None = None) -> str | None:
    c = client()
    if c is None:
        return None
    try:
        resp = c.beta.messages.create(
            model=settings.assistant_model,
            max_tokens=4000,
            system=[{"type": "text", "text": SYSTEM, "cache_control": {"type": "ephemeral"}}],
            messages=_messages(body, near, notes),
            output_config={"effort": "low"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.AuthenticationError:
        log.error("assistant: ANTHROPIC_API_KEY was rejected")
        return None
    except anthropic.RateLimitError:
        log.warning("assistant: AI rate limited")
        return None
    except anthropic.APIStatusError as e:
        log.warning("assistant: AI error %s (request %s)", e.status_code, getattr(e, "request_id", None))
        return None
    except anthropic.APIConnectionError:
        log.warning("assistant: AI service unreachable")
        return None
    if resp.stop_reason == "refusal":
        return None
    text = "".join(b.text for b in resp.content if b.type == "text").strip()
    return text or None


@router.get("")
def status():
    """Whether AI answers are on (the web app still works without them)."""
    return {"ai": bool(settings.anthropic_api_key), "languages": sorted(LANGS)}


@router.post("", response_model=AskOut, dependencies=[Depends(strict_rate_limit)])
def ask(body: AskIn, request: Request, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    if body.lang not in LANGS:
        raise HTTPException(422, "Unknown language.")
    topic = topic_of(body.message)
    notes = knowledge.search(body.message)
    if notes and topic not in ("emergency", "book"):
        topic = "skin_info"
    # A question matching an emergency entry (e.g. skin peeling with fever after a new medicine) gets the 108 card too
    emergency = topic == "emergency" or any(e.urgency == "emergency" for e in notes[:1])
    near = nearest_doctors(db, user) if topic in ("book", "skin_info") else []
    answer = None
    if settings.anthropic_api_key and _daily_ok(client_ip(request)):
        answer = ask_ai(body, near, notes)
    cards = [ConditionCard(**knowledge.card(e, body.lang)) for e in notes]
    return AskOut(answer=answer, source="ai" if answer else "help", topic=topic, emergency=emergency, doctors=near, conditions=cards)
