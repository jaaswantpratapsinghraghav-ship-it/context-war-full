from __future__ import annotations
from enum import Enum
from typing import Any, Optional
from pydantic import BaseModel


class Status(str, Enum):
    ELIGIBLE = "ELIGIBLE"
    NOT_ELIGIBLE = "NOT ELIGIBLE"
    INSUFFICIENT = "INSUFFICIENT EVIDENCE"
    CONFLICTING = "CONFLICTING EVIDENCE"


class Verdict(str, Enum):
    VERIFIED = "verified"
    FAILED = "failed"
    UNKNOWN = "unknown"
    CONFLICTING = "conflicting"


class Requirement(BaseModel):
    id: str
    text: str
    field: Optional[str] = None      # marks_percent, annual_income, course, age, attendance_percent, status
    op: Optional[str] = None         # >=, >, <=, <, ==, in
    value: Any = None
    ambiguous: bool = False
    reason: str = ""


class RawDocument(BaseModel):
    name: str
    pages: list[str]
    note: str = ""                   # extraction note, e.g. "OCR unavailable"


class Fact(BaseModel):
    field: str
    value: Any
    doc_id: str
    page: int
    reliability: float
    snippet: str


class ParsedDocument(BaseModel):
    id: str
    name: str
    doc_type: str
    reliability: float
    readable: bool
    student_name: Optional[str] = None
    facts: list[Fact] = []
    injection_lines: list[str] = []
    exclusion: Optional[str] = None
    notes: list[str] = []


class EvidenceRef(BaseModel):
    doc_id: str
    doc_name: str
    page: int
    field: str
    value: str
    snippet: str
    satisfies: Optional[bool] = None


class RequirementResult(BaseModel):
    id: str
    text: str
    verdict: Verdict
    reason: str
    evidence: list[EvidenceRef] = []


class SelectedRecord(BaseModel):
    doc_id: str
    name: str
    doc_type: str
    reliability: float
    covers: list[str]
    why: str


class ConsideredRecord(BaseModel):
    doc_id: str
    name: str
    doc_type: str
    role: str        # selected | redundant | irrelevant | excluded
    reason: str


class Decision(BaseModel):
    status: Status
    summary: str
    selected: list[SelectedRecord]
    requirements: list[RequirementResult]
    missing: list[dict]
    contradictions: list[dict]
    considered: list[ConsideredRecord]
    limitations: list[str]
    evidence_strength: str
    budget_exceeded: bool = False
    mode: str = "deterministic"      # never overwritten by AI output
    ai_narrative: Optional[str] = None
