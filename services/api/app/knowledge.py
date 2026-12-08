"""Skin knowledge base for Sahayak (plan v7, phases 2–3).

`knowledge/conditions.json` holds short descriptions of about 50 common skin problems, written in our own words from
facts in Roxburgh's Common Skin Diseases (17th ed.), in English and Hindi, with no medicine names or doses. Entries
are not yet reviewed by a doctor, so they are only ever shown as general information next to "see a doctor".

`search()` finds the entries a question is about: BM25 over each entry's names and text, plus a strong bonus when one
of the entry's names appears in the question as whole words (so "दादा" does not match "दाद"). In-process and free:
no embeddings, no network.
"""
from __future__ import annotations

import json
import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent / "knowledge" / "conditions.json"
SOURCE = "Roxburgh's Common Skin Diseases, 17th ed."

# Splits on spaces and punctuation only: Devanagari vowel signs are not \w, so \w+ would cut Hindi words apart.
_SPLIT = re.compile(r"[\s,.;:!?()\[\]{}\"'“”‘’/|।॥\-–—_*+=<>#@&%^~`0-9]+")
STOP = set(
    """a an the is are am was were be been i my me we our you your it its this that these those of on in at to for from
    with and or but not no do does did have has had can could will would should what which who how why when where there
    here please tell about any some very much more most also just get got now one two after before then than so if
    है हैं था थी थे हो होता होती रहा रही रहे में का की के को से पर और या भी तो क्या कैसे क्यों कब कहाँ कहां मेरे मेरी मेरा मुझे
    हम आप यह ये वह वो एक बहुत कुछ जो लिए नहीं ना हुआ हुई हुए गया गई गए कर करें करना जाता जाती जा""".split()
)
# Words too common in skin questions to point at one entry on their own.
WEAK = set("skin rash spot spots patch patches itch itchy itching red त्वचा दाग दाने खुजली लाल".split())


def norm(text: str) -> str:
    """Lower case; Hindi spelled with or without the nukta (सफ़ेद / सफेद) or chandrabindu (घमौरियाँ / घमौरियां) is the same."""
    return text.lower().replace("़", "").replace("ँ", "ं")


def tokens(text: str) -> list[str]:
    return [w for w in _SPLIT.split(norm(text)) if w and w not in STOP]


@dataclass(frozen=True)
class Entry:
    id: str
    urgency: str
    contagious: str
    pic: str
    names_en: tuple[str, ...]
    names_hi: tuple[str, ...]
    en: dict
    hi: dict
    look_alikes: tuple[str, ...]
    source: str


class Index:
    def __init__(self, entries: list[Entry]):
        self.entries = entries
        self.docs: list[Counter] = []
        self.names: list[list[tuple[str, ...]]] = []
        for e in entries:
            names = [*e.names_en, *e.names_hi]
            text = " ".join([*names, *names, *names, *e.en.values(), *e.hi.values()])  # names count three times
            self.docs.append(Counter(tokens(text)))
            self.names.append([tuple(tokens(n)) for n in names if tokens(n)])
        self.avgdl = sum(sum(d.values()) for d in self.docs) / max(len(self.docs), 1)
        df: Counter = Counter()
        for d in self.docs:
            df.update(d.keys())
        n = len(self.docs)
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}

    def _bm25(self, q: list[str], i: int, k1: float = 1.2, b: float = 0.75) -> float:
        d = self.docs[i]
        dl = sum(d.values())
        s = 0.0
        for w in q:
            f = d.get(w, 0)
            if f:
                s += self.idf[w] * f * (k1 + 1) / (f + k1 * (1 - b + b * dl / self.avgdl))
        return s

    def search(self, text: str, k: int = 3) -> list[tuple[Entry, float]]:
        q = tokens(text)
        if not q:
            return []
        strong = [w for w in q if w not in WEAK]
        out = []
        for i, e in enumerate(self.entries):
            hit = max((len(n) for n in self.names[i] if _contains(q, n) and not all(w in WEAK for w in n)), default=0)
            score = self._bm25(q, i) + (8.0 + 2.0 * hit if hit else 0.0)
            # Without a name in the question, ask for real evidence: a high score from at least two distinct words
            # that are not just "skin / rash / itchy".
            matched = {w for w in strong if w in self.docs[i]}
            if hit or (score >= 9.0 and len(matched) >= 2):
                out.append((e, round(score, 2)))
        out.sort(key=lambda x: -x[1])
        if out:  # keep only entries close to the best one
            top = out[0][1]
            out = [x for x in out if x[1] >= 0.5 * top]
        return out[:k]


def _contains(q: list[str], name: tuple[str, ...]) -> bool:
    n = len(name)
    return any(tuple(q[j : j + n]) == name for j in range(len(q) - n + 1))


@lru_cache(maxsize=1)
def index() -> Index:
    data = json.loads(PATH.read_text(encoding="utf-8"))
    entries = [
        Entry(
            id=c["id"], urgency=c["urgency"], contagious=c["contagious"], pic=c["pic"],
            names_en=tuple(c["names_en"]), names_hi=tuple(c["names_hi"]), en=c["en"], hi=c["hi"],
            look_alikes=tuple(c["look_alikes"]), source=c["source"],
        )
        for c in data["conditions"]
    ]
    return Index(entries)


def search(text: str, k: int = 3) -> list[Entry]:
    return [e for e, _ in index().search(text, k)]


HINDI_TEXT = {"hi", "raj", "bho"}  # languages that show the Hindi card text; the others show English


def card(e: Entry, lang: str) -> dict:
    hi = lang in HINDI_TEXT
    t = e.hi if hi else e.en
    names = e.names_hi if hi else e.names_en
    # The first Hindi names are in Devanagari; skip Latin spellings like "daad" for the title
    title = next((n for n in names if not re.fullmatch(r"[a-z' ]+", n)), names[0]) if hi else names[0].capitalize()
    return {
        "id": e.id, "urgency": e.urgency, "contagious": e.contagious, "pic": e.pic, "lang": "hi" if hi else "en",
        "name": title, "what": t["what"], "looks": t["looks"], "when": t["when"], "tips": t.get("tips", ""),
        "source": f"{SOURCE}, {e.source}",
    }


def reference_note(entries: list[Entry]) -> str:
    """The notes the AI may draw on, in English (it translates). Marked as unreviewed general information."""
    parts = []
    for e in entries:
        t = e.en
        parts.append(
            f"[{e.names_en[0]} | urgency: {e.urgency} | {SOURCE}, {e.source}] What: {t['what']} Looks: {t['looks']} "
            f"When to see a doctor: {t['when']}" + (f" Good to know: {t['tips']}" if t.get("tips") else "")
        )
    return " || ".join(parts)
