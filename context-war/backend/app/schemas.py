"""Response schemas. SessionOut is the Decision produced by the engine plus session metadata and the
intermediate analysis (parsed requirements / parsed documents) needed to explain it."""
from __future__ import annotations
from typing import Optional
from pydantic import BaseModel
from .models import Decision, Fact, Requirement


class DocumentView(BaseModel):
    doc_id: str
    name: str
    size_bytes: int
    pages: int
    extraction_note: str = ""
    doc_type: str
    reliability: float
    readable: bool
    student_name: Optional[str] = None
    facts: list[Fact] = []
    injection_lines: list[str] = []
    exclusion: Optional[str] = None
    notes: list[str] = []


class ProcessingError(BaseModel):
    file: str
    code: str
    message: str


class SessionOut(Decision):
    session_id: str
    created_at: str
    student_name: Optional[str] = None
    as_of: str
    processing_ms: int
    policy: str
    parsed_requirements: list[Requirement]
    documents: list[DocumentView]
    processing_errors: list[ProcessingError] = []


class ExtractOut(BaseModel):
    documents: list[DocumentView]
    parsed_requirements: Optional[list[Requirement]] = None
    processing_errors: list[ProcessingError] = []
