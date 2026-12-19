"""Agent 1 - Requirement Analyzer (deterministic rule parser).
Lines it cannot turn into a verifiable rule are flagged ambiguous, never guessed."""
from __future__ import annotations
import re
from .models import Requirement

UNITS = {"lakh": 1e5, "lakhs": 1e5, "lac": 1e5, "lacs": 1e5, "lpa": 1e5,
         "crore": 1e7, "crores": 1e7, "k": 1e3}
MARK_WORDS = ("mark", "percentage", "aggregate", "score", "exam", "result", "grade")
# Education-stage references: "75% in 12th", "60% in boards" etc. are marks thresholds.
STUDY_RE = re.compile(r"\b(?:\d{1,2}(?:th|st)|xii|xi|class|std|standard|boards?|intermediate|hsc|sslc|"
                      r"cbse|icse|diploma|semester|graduation|degree|qualifying)\b")
AMBIG = "Could not map this to a deterministic, verifiable rule; needs clarification or manual review."


def amount(num: str, unit: str | None) -> float:
    return float(num.replace(",", "").rstrip(".")) * UNITS.get((unit or "").lower(), 1)


def _op(word: str) -> str:
    w = word.lower()
    if any(k in w for k in ("not less", "not younger", "at least", "minimum", "min")):
        return ">="
    if w in ("above", "over"):
        return ">"
    if any(k in w for k in ("below", "under", "less than", "younger", "<")) and "not" not in w:
        return "<"
    return "<="


def parse_line(text: str, rid: str) -> Requirement:
    t = text.lower()
    base = dict(id=rid, text=text.strip())

    m = re.search(r"\bage\b.*?(not (?:more|older|less|younger) than|below|under|less than|younger than|at most|"
                  r"maximum(?: of)?|up to|at least|minimum(?: of)?|above|over)\s*(\d{1,3})", t)
    if m:
        return Requirement(**base, field="age", op=_op(m.group(1)), value=int(m.group(2)))

    m = re.search(r"income.*?(below|under|not exceed(?:ing)?|not more than|less than|up to|maximum(?: of)?|at most|<=|<)"
                  r"\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d+)?)\s*(lakhs?|lacs?|lpa|crores?|k\b)?", t)
    if m:
        return Requirement(**base, field="annual_income", op=_op(m.group(1)), value=amount(m.group(2), m.group(3)))

    m = (re.search(r"(minimum|min\.?|at least|not less than|no less than|>=|above|over)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*%", t)
         or re.search(r"(\d+(?:\.\d+)?)\s*%\s*(or above|or more|and above|or higher|minimum)", t))
    if m:
        if m.group(1)[0].isdigit():
            val, op = float(m.group(1)), ">="
        else:
            val, op = float(m.group(2)), _op(m.group(1))
        if "attendance" in t:
            return Requirement(**base, field="attendance_percent", op=op, value=val)
        if any(k in t for k in MARK_WORDS) or STUDY_RE.search(t):
            return Requirement(**base, field="marks_percent", op=op, value=val)
        return Requirement(**base, ambiguous=True, reason="Percentage threshold given but it is unclear what it applies to.")

    m = re.search(r"enrol{1,2}ed (?:in|for|into)\s+(?:a |an |the )?(?:full[- ]time )?(.+?)"
                  r"(?:\s+(?:program(?:me)?|course|degree))?\s*\.?\s*$", t)
    if m:
        opts = [o.strip() for o in re.split(r"/|,|\bor\b", m.group(1)) if o.strip()]
        return Requirement(**base, field="course", op="in", value=opts)

    if re.search(r"currently enrol|active(?:ly)? enrol|enrolled and active", t):
        return Requirement(**base, field="status", op="==", value="active")

    return Requirement(**base, ambiguous=True, reason=AMBIG)


def parse_requirements(policy: str) -> list[Requirement]:
    out: list[Requirement] = []
    for chunk in re.split(r"[\n;]+", policy or ""):
        line = re.sub(r"^\s*(?:[-*•]|\d+[.)])\s*", "", chunk).strip()
        if len(line) < 4 or line.endswith(":") or line.startswith("#"):
            continue
        out.append(parse_line(line, f"R{len(out) + 1}"))
    return out
