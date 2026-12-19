"""Agent 4 - deterministic Verification Engine. Pure code, no LLM involvement."""
from __future__ import annotations
import operator, re
from datetime import date
from .models import Requirement, RequirementResult, Verdict, EvidenceRef, ParsedDocument, Fact

SOURCE = {"age": "dob"}          # requirement field -> fact field it is derived from
TIER = 0.1                       # facts within this reliability of the best are "equally trusted"
OPS = {">=": operator.ge, ">": operator.gt, "<=": operator.le, "<": operator.lt}
ALIASES = {"btech": ["bachelor of technology"], "be": ["bachelor of engineering"],
           "mtech": ["master of technology"], "bsc": ["bachelor of science"]}


def _norm(s: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", str(s).lower().replace(".", "")).split())


def _course_ok(course, options) -> bool:
    c = f" {_norm(course)} "
    return any(f" {t} " in c for o in options for t in [_norm(o)] + ALIASES.get(_norm(o), []) if t)


def _rule(req: Requirement) -> str:
    v = ", ".join(req.value) if isinstance(req.value, list) else req.value
    return f"{req.field} {req.op} {v}"


def check(req: Requirement, fact: Fact, as_of: date) -> tuple[bool, str]:
    v = fact.value
    if req.field == "age":
        d = date.fromisoformat(v)
        age = as_of.year - d.year - ((as_of.month, as_of.day) < (d.month, d.day))
        return OPS[req.op](age, req.value), f"age {age} (born {v})"
    if req.op == "in":
        return _course_ok(v, req.value), str(v)
    if req.op == "==":
        return v == req.value, str(v)
    return OPS[req.op](float(v), float(req.value)), str(v)


def determine(req: Requirement, docs: list[ParsedDocument], as_of: date):
    """Returns (result, groups). Each group is a set of doc ids; the final evidence set must
    contain at least one doc from every group for the verdict to be demonstrable."""
    if req.ambiguous or not req.field:
        return RequirementResult(id=req.id, text=req.text, verdict=Verdict.UNKNOWN, reason=req.reason), []
    src = SOURCE.get(req.field, req.field)
    by_doc = {d.id: d for d in docs}
    facts = [f for d in docs for f in d.facts if f.field == src]
    if not facts:
        return RequirementResult(id=req.id, text=req.text, verdict=Verdict.UNKNOWN,
                                 reason=f"No usable record contains '{src}'."), []
    top = max(f.reliability for f in facts)
    tier = [f for f in facts if f.reliability >= top - TIER]
    rows = [(f, *check(req, f, as_of)) for f in tier]
    refs = [EvidenceRef(doc_id=f.doc_id, doc_name=by_doc[f.doc_id].name, page=f.page, field=f.field,
                        value=shown, snippet=f.snippet, satisfies=ok) for f, ok, shown in rows]
    passed = {f.doc_id for f, ok, _ in rows if ok}
    failed = {f.doc_id for f, ok, _ in rows if not ok}
    # lower-reliability facts that disagree with the decision are surfaced, not silently used
    lower = [f for f in facts if f not in tier and check(req, f, as_of)[0] != bool(passed and not failed)]
    note = f" Lower-reliability record(s) {sorted({f.doc_id for f in lower})} disagree and were outweighed." if lower else ""
    if passed and failed:
        return (RequirementResult(id=req.id, text=req.text, verdict=Verdict.CONFLICTING, evidence=refs,
                reason=f"Equally reliable records disagree on '{req.field}' (rule: {_rule(req)})."), [passed, failed])
    ok = bool(passed)
    shown = "; ".join(f"{r.doc_id}:{r.value}" for r in refs)
    return (RequirementResult(id=req.id, text=req.text, evidence=refs,
            verdict=Verdict.VERIFIED if ok else Verdict.FAILED,
            reason=f"{shown} {'satisfies' if ok else 'does NOT satisfy'} rule ({_rule(req)}).{note}"),
            [passed or failed])
