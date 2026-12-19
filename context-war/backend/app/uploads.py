"""Secure intake of uploaded files.

Nothing is ever written to disk and the client-supplied filename is never used as a path: files are read into
memory with a hard size cap, content is sniffed against the claimed extension, and names are sanitised for display.
Per-file problems become `processing_errors`; the remaining files are still verified."""
from __future__ import annotations
import re
from dataclasses import dataclass, field
from fastapi import UploadFile
from .extraction import ALLOWED, MAX_BYTES, extract_text
from .models import RawDocument

PNG, JPG, PDF = b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"%PDF-"


@dataclass
class Intake:
    name: str                       # sanitised display name
    size: int
    raw: RawDocument


@dataclass
class IntakeResult:
    accepted: list[Intake] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)


def safe_name(name: str | None, index: int) -> str:
    base = (name or "").replace("\\", "/").rsplit("/", 1)[-1]
    base = re.sub(r"[\x00-\x1f\x7f]", "", base).strip()
    return base[:120] or f"upload-{index + 1}"


def _ext(name: str) -> str:
    return "." + name.rsplit(".", 1)[-1].lower() if "." in name else ""


def sniff(ext: str, data: bytes) -> str | None:
    """Return an error message when the bytes do not match the claimed extension."""
    if ext == ".pdf" and not data.lstrip()[:5] == PDF:
        return "File content is not a PDF"
    if ext == ".png" and not data.startswith(PNG):
        return "File content is not a PNG image"
    if ext in (".jpg", ".jpeg") and not data.startswith(JPG):
        return "File content is not a JPEG image"
    if ext in (".txt", ".md"):
        if b"\x00" in data[:4096]:
            return "File content is binary, not text"
    return None


def read_limited(upload: UploadFile, limit: int) -> tuple[bytes, bool]:
    """Read at most limit+1 bytes so an oversized upload is detected without buffering all of it."""
    data = upload.file.read(limit + 1)
    return data[:limit], len(data) > limit


def ingest(uploads: list[UploadFile], max_total: int) -> IntakeResult:
    res, total = IntakeResult(), 0
    for i, up in enumerate(uploads):
        name = safe_name(up.filename, i)

        def reject(code: str, msg: str):
            res.errors.append({"file": name, "code": code, "message": msg})

        ext = _ext(name.lower())
        if ext not in ALLOWED:
            reject("unsupported_type", f"Unsupported file type '{ext or 'none'}'. Allowed: {', '.join(sorted(ALLOWED))}")
            continue
        data, too_big = read_limited(up, MAX_BYTES)
        if too_big:
            reject("file_too_large", f"File exceeds the {MAX_BYTES // 1024 // 1024} MB per-file limit")
            continue
        if not data:
            reject("empty_file", "File is empty")
            continue
        total += len(data)
        if total > max_total:
            reject("total_too_large", f"Total upload exceeds {max_total // 1024 // 1024} MB")
            continue
        bad = sniff(ext, data)
        if bad:
            reject("content_mismatch", bad)
            continue
        try:
            raw = extract_text(name, data)
        except ValueError as e:
            reject("invalid_file", str(e))
            continue
        except Exception as e:      # extraction libraries can fail in unexpected ways on hostile input
            reject("extraction_failed", f"Could not process file ({type(e).__name__})")
            continue
        res.accepted.append(Intake(name=name, size=len(data), raw=raw))
    return res
