from app.engine import run_verification
from app.models import RawDocument
from .scenarios import SCENARIOS, AS_OF, NAME


def run(s):
    raws = [RawDocument(name=d["name"], pages=[d["text"]], note=d["note"]) for d in s["docs"]]
    return run_verification(s["policy"], raws, student_name=s.get("student"), as_of=AS_OF)


def check(s, dec):
    errs, names = [], {x.name for x in dec.selected}
    if dec.status.value != s["status"]: errs.append(f"status {dec.status.value} != {s['status']}")
    if len(dec.selected) > 5: errs.append("more than 5 records selected")
    if "selected" in s and names != s["selected"]: errs.append(f"selected {sorted(names)} != {sorted(s['selected'])}")
    if "max_selected" in s and len(names) > s["max_selected"]: errs.append(f"selected {len(names)} > {s['max_selected']}")
    got = {m["field"] for m in dec.missing if m["field"]}
    if not s.get("missing", set()) <= got: errs.append(f"missing {got} lacks {s['missing']}")
    if "ambiguous" in s and sum(1 for m in dec.missing if m["field"] is None) != s["ambiguous"]: errs.append("ambiguity not reported")
    if "limitation" in s and not any(s["limitation"] in l for l in dec.limitations): errs.append("limitation not reported")
    if "injection" in s and not any(s["injection"] in l and "ignored" in l for l in dec.limitations): errs.append("injection not flagged")
    if s.get("budget") != dec.budget_exceeded and "budget" in s: errs.append("budget flag wrong")
    # no unsupported claims: every verified/failed requirement must cite evidence from a selected record
    for r in dec.requirements:
        if r.verdict.value in ("verified", "failed") and not r.evidence: errs.append(f"{r.id} verdict without evidence")
    return errs
