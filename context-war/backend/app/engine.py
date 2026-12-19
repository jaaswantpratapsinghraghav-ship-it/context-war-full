"""Orchestrates the pipeline. The decision is built ONLY from extracted facts + deterministic rules."""
from __future__ import annotations
import hashlib, re
from dataclasses import dataclass
from datetime import date
from .models import *
from .requirements import parse_requirements
from .extraction import parse_document
from .verify import determine
from .selection import select_minimal

MAX_RECORDS = 5
NEED = {"marks_percent": "academic transcript / marksheet", "annual_income": "income certificate",
        "course": "enrollment certificate / bonafide", "status": "enrollment certificate / bonafide",
        "age": "ID document showing date of birth", "attendance_percent": "attendance record / enrollment certificate"}


def _name_key(s): return " ".join(sorted(re.sub(r"[^a-z ]", " ", s.lower()).split()))


@dataclass
class Analysis:
    """Decision plus the intermediate results the API/UI needs to explain it."""
    decision: Decision
    requirements: list[Requirement]
    documents: list[ParsedDocument]      # post-dedup / post-name-check (exclusions populated)


def run_verification(policy: str, raw_docs: list[RawDocument], student_name: str | None = None,
                     as_of: date | None = None) -> Decision:
    return analyze(policy, raw_docs, student_name, as_of).decision


def analyze(policy: str, raw_docs: list[RawDocument], student_name: str | None = None,
            as_of: date | None = None) -> Analysis:
    as_of = as_of or date.today()
    reqs = parse_requirements(policy)
    docs = [parse_document(r, f"D{i + 1:02d}") for i, r in enumerate(raw_docs)]

    seen: dict[str, str] = {}
    for d, r in zip(docs, raw_docs):
        if d.exclusion:
            continue
        h = hashlib.sha256(re.sub(r"\s+", " ", "\n".join(r.pages).lower()).strip().encode()).hexdigest()
        if h in seen:
            d.exclusion = f"duplicate of {seen[h]}"
        else:
            seen[h] = d.id
        if student_name and d.student_name and _name_key(d.student_name) != _name_key(student_name):
            d.exclusion = f"belongs to a different student ('{d.student_name}')"
    valid = [d for d in docs if not d.exclusion]
    rel = {d.id: d.reliability for d in valid}

    pairs = [determine(rq, valid, as_of) for rq in reqs]
    results = [p[0] for p in pairs]
    glist = [(res.id, g, 10 if res.verdict == Verdict.FAILED else 1) for res, gs in pairs for g in gs]
    sel, complete = select_minimal(glist, rel, MAX_RECORDS)
    selset = set(sel)

    full_ev = {res.id: list(res.evidence) for res, _ in pairs}
    for res, gs in pairs:
        if res.verdict in (Verdict.VERIFIED, Verdict.FAILED) and any(not (g & selset) for g in gs):
            res.verdict, res.reason = Verdict.UNKNOWN, "Provable only with records beyond the 5-record limit. " + res.reason
        res.evidence = [e for e in res.evidence if e.doc_id in selset]

    verdicts = {r.verdict for r in results}
    if not results:
        status = Status.INSUFFICIENT
    elif Verdict.FAILED in verdicts:
        status = Status.NOT_ELIGIBLE
    elif Verdict.CONFLICTING in verdicts:
        status = Status.CONFLICTING
    elif Verdict.UNKNOWN in verdicts:
        status = Status.INSUFFICIENT
    else:
        status = Status.ELIGIBLE

    by_id = {d.id: d for d in docs}
    selected = []
    for did in sel:
        d = by_id[did]
        covers = [res.id for res, gs in pairs if any(did in g for g in gs)]
        proves = [f"{res.id} ({e.field}={e.value})" for res in results for e in res.evidence if e.doc_id == did]
        selected.append(SelectedRecord(doc_id=did, name=d.name, doc_type=d.doc_type, reliability=d.reliability,
                                       covers=covers, why="Proves " + ", ".join(proves)))
    considered = []
    for d in docs:
        if d.id in selset:
            role, why = "selected", "Required to cover " + ", ".join(next(s.covers for s in selected if s.doc_id == d.id))
        elif d.exclusion:
            role, why = "excluded", d.exclusion
        elif d.facts and any(f.field in ("marks_percent", "annual_income", "course", "status", "dob", "attendance_percent")
                             and any(rq.field and (rq.field == f.field or (rq.field == "age" and f.field == "dob")) for rq in reqs)
                             for f in d.facts):
            role, why = "redundant", "Relevant, but every requirement it supports is already proven by a selected record (or by a more reliable one)"
        else:
            role, why = "irrelevant", "Contains no fact needed by any requirement"
        considered.append(ConsideredRecord(doc_id=d.id, name=d.name, doc_type=d.doc_type, role=role, reason=why))

    rq_by_id = {r.id: r for r in reqs}
    missing = []
    for res in results:
        if res.verdict == Verdict.UNKNOWN:
            rq = rq_by_id[res.id]
            missing.append({"requirement_id": res.id, "requirement": res.text, "field": None if rq.ambiguous else rq.field,
                            "needed": "clarified requirement" if rq.ambiguous else NEED.get(rq.field, "supporting record"),
                            "reason": res.reason})
    contradictions = [{"requirement_id": res.id, "field": rq_by_id[res.id].field,
                       "records": [{"doc_id": e.doc_id, "value": e.value, "satisfies": e.satisfies} for e in full_ev[res.id]]}
                      for res in results if res.verdict == Verdict.CONFLICTING]

    lim = ["Document authenticity is not verified; only internal content and cross-record consistency are checked.",
           "Document issue dates/recency are not evaluated in this version."]
    lim += [f"{d.id} ({d.name}) excluded: {d.exclusion}" for d in docs if d.exclusion and d.exclusion.startswith(("unreadable", "belongs"))]
    lim += [f"{d.id} ({d.name}): {n}" for d in docs for n in d.notes]
    if not complete:
        lim.append(f"Proof would need more than {MAX_RECORDS} records; requirements outside the limit are reported as unknown.")
    if any(r.ambiguous for r in reqs):
        lim.append("Some policy lines are ambiguous and cannot be verified automatically.")

    strength = "n/a"
    if status in (Status.ELIGIBLE, Status.NOT_ELIGIBLE) and selected:
        m = min(s.reliability for s in selected)
        strength = "high" if m >= 0.85 else "medium" if m >= 0.6 else "low"
    nv = sum(r.verdict == Verdict.VERIFIED for r in results)
    summary = f"{status.value}: {nv}/{len(results)} requirements verified using {len(selected)} record(s)."
    failed = [r.id for r in results if r.verdict == Verdict.FAILED]
    if failed:
        summary += f" Failed: {', '.join(failed)}."
    decision = Decision(status=status, summary=summary, selected=selected, requirements=results, missing=missing,
                        contradictions=contradictions, considered=considered, limitations=lim,
                        evidence_strength=strength, budget_exceeded=not complete)
    return Analysis(decision=decision, requirements=reqs, documents=docs)
