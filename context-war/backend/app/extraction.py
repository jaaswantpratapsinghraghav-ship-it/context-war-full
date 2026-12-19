"""Agent 2 - Document Intelligence. Document text is UNTRUSTED DATA: injection-like
lines are dropped before fact extraction and never interpreted as instructions."""
from __future__ import annotations
import io, re
from datetime import datetime
from .models import RawDocument, ParsedDocument, Fact
from .requirements import amount

MAX_BYTES = 5 * 1024 * 1024
ALLOWED = {".txt", ".md", ".pdf", ".png", ".jpg", ".jpeg"}
MIN_CHARS = 20
MAX_PDF_PAGES = 20          # bounds OCR cost; pages beyond this are ignored and reported

INJECTION = [r"ignore (?:all |any )?(?:the )?(?:previous|prior|above)", r"disregard", r"system prompt",
             r"you are now", r"mark (?:this|the) student as", r"\boverride\b", r"select only this",
             r"as an ai", r"new instructions?"]

TYPES = [  # order matters: first match wins
    ("self_declaration", 0.4, r"self[- ]declaration|self declared|affidavit"),
    ("income_certificate", 0.9, r"income certificate"),
    ("academic_transcript", 0.95, r"mark ?sheet|transcript|grade card|statement of marks"),
    ("enrollment_certificate", 0.9, r"bonafide|enrol{1,2}ment (?:letter|certificate|verification)|admission letter|student status"),
    ("identity_document", 0.9, r"aadhaar|passport|id card|birth certificate|identity"),
]
BAD_NAME_KEYS = ("father", "mother", "guardian", "parent", "issuer", "institution", "university", "college", "authority", "officer", "signed")
ACTIVE = ("active", "enrolled", "currently enrolled", "continuing", "ongoing")
INACTIVE = ("dropped", "withdrawn", "suspended", "graduated", "discontinued", "terminated")


def extract_text(filename: str, data: bytes) -> RawDocument:
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED:
        raise ValueError(f"Unsupported file type '{ext}'. Allowed: {sorted(ALLOWED)}")
    if len(data) > MAX_BYTES:
        raise ValueError(f"File exceeds {MAX_BYTES // 1024 // 1024} MB limit")
    if ext in (".txt", ".md"):
        return RawDocument(name=filename, pages=[data.decode("utf-8", errors="replace")])
    if ext == ".pdf":
        try:
            import pymupdf as fitz
        except ImportError:          # older PyMuPDF releases only expose `fitz`
            import fitz
        try:
            pdf = fitz.open(stream=data, filetype="pdf")
        except Exception as e:
            return RawDocument(name=filename, pages=[""], note=f"PDF could not be opened: {e}")
        if pdf.needs_pass:
            return RawDocument(name=filename, pages=[""], note="PDF is password-protected and cannot be read")
        pages, notes = [], []
        for i, p in enumerate(pdf):
            if i >= MAX_PDF_PAGES:
                notes.append(f"only the first {MAX_PDF_PAGES} of {len(pdf)} pages were read")
                break
            txt = p.get_text()
            if len(txt.strip()) < MIN_CHARS:
                ocr, why = _ocr(p.get_pixmap(dpi=200).tobytes("png"))
                if ocr is None:
                    notes.append(f"page {i + 1}: no text layer; {why}")
                else:
                    txt = ocr
            pages.append(txt)
        return RawDocument(name=filename, pages=pages or [""], note="; ".join(notes))
    txt, why = _ocr(data)
    return RawDocument(name=filename, pages=[txt or ""], note="" if txt is not None else why)


def _ocr(png_bytes: bytes):
    try:
        import pytesseract
        from PIL import Image
        pytesseract.get_tesseract_version()
        return pytesseract.image_to_string(Image.open(io.BytesIO(png_bytes))), ""
    except Exception as e:
        return None, f"OCR unavailable ({type(e).__name__})"


def _date(s: str):
    for f in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d %B %Y", "%B %d, %Y", "%d %b %Y"):
        try:
            return datetime.strptime(s.strip().rstrip("."), f).date().isoformat()
        except ValueError:
            pass
    return None


def _date_in(s: str):
    """Find a date embedded in free text (OCR lines rarely isolate the value)."""
    d = _date(s)
    if d:
        return d
    m = re.search(r"\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|"
                  r"\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4}", s)
    return _date(m.group()) if m else None


def _kv_facts(key: str, val: str, pno: int, line: str, add, doc: ParsedDocument):
    num = re.search(r"\d+(?:\.\d+)?", val)
    if "attendance" in key and num:
        add("attendance_percent", float(num.group()), pno, line)
    elif re.search(r"marks obtained|total marks", key):
        mm = re.search(r"(\d+(?:\.\d+)?)\s*(?:/|out of)\s*(\d+(?:\.\d+)?)", val)
        if mm and float(mm.group(2)) > 0:
            add("marks_percent", round(float(mm.group(1)) / float(mm.group(2)) * 100, 2), pno, line)
    elif re.search(r"aggregate|percentage|overall (?:marks|score)", key) and num:
        add("marks_percent", float(num.group()), pno, line)
    elif "income" in key:
        mm = re.search(r"([\d,]+(?:\.\d+)?)\s*(lakhs?|lacs?|lpa|crores?|k\b)?", val.lower().replace("₹", ""))
        if mm and re.search(r"\d", mm.group(1)):
            add("annual_income", amount(mm.group(1), mm.group(2)), pno, line)
    elif re.search(r"course|program|degree", key):
        add("course", val, pno, line)
    elif "status" in key:
        v = val.lower()
        if any(w in v for w in INACTIVE):
            add("status", "inactive", pno, line)
        elif any(w in v for w in ACTIVE):
            add("status", "active", pno, line)
    elif re.search(r"date of birth|\bdob\b", key):
        d = _date(val)
        if d:
            add("dob", d, pno, line)
    elif key in ("name", "student name", "candidate name", "name of student", "name of the student", "full name") \
            and not any(b in key for b in BAD_NAME_KEYS):
        doc.student_name = doc.student_name or val


def _freeform_facts(line: str, pno: int, add, doc: ParsedDocument):
    """OCR output often loses the 'key: value' layout; pull a fact from a keyword and
    value appearing in the same line. Mirrors _kv_facts priority, one fact per line."""
    low = line.lower()
    if "attendance" in low:
        m = re.search(r"attendance\D{0,30}?(\d+(?:\.\d+)?)\s*%", low)
        if m:
            add("attendance_percent", float(m.group(1)), pno, line)
            return
    if re.search(r"marks obtained|total marks", low):
        mm = re.search(r"(\d+(?:\.\d+)?)\s*(?:/|out of)\s*(\d+(?:\.\d+)?)", low)
        if mm and float(mm.group(2)) > 0:
            add("marks_percent", round(float(mm.group(1)) / float(mm.group(2)) * 100, 2), pno, line)
            return
    if re.search(r"aggregate|percentage|overall|marks|score|result|grade", low):
        m = re.search(r"(\d+(?:\.\d+)?)\s*%", low)
        if m:
            add("marks_percent", float(m.group(1)), pno, line)
            return
        mm = re.search(r"(\d+(?:\.\d+)?)\s*(?:/|out of)\s*(\d+(?:\.\d+)?)", low)
        if mm and float(mm.group(2)) > 0:
            add("marks_percent", round(float(mm.group(1)) / float(mm.group(2)) * 100, 2), pno, line)
            return
    if "income" in low:
        mm = re.search(r"income\D{0,40}?([\d,]+(?:\.\d+)?)\s*(lakhs?|lacs?|lpa|crores?|k\b)?",
                       low.replace("₹", " "))
        if mm and re.search(r"\d", mm.group(1)):
            add("annual_income", amount(mm.group(1), mm.group(2)), pno, line)
            return
    m = re.search(r"(?:course|program(?:me)?|degree)\s*[:\-]?\s*([A-Za-z].{1,80}?)\s*$", line, re.I)
    if m:
        add("course", m.group(1), pno, line)
        return
    if "status" in low:
        if any(w in low for w in INACTIVE):
            add("status", "inactive", pno, line)
            return
        if any(w in low for w in ACTIVE):
            add("status", "active", pno, line)
            return
    if re.search(r"date of birth|\bdob\b|\bborn\b", low):
        d = _date_in(line)
        if d:
            add("dob", d, pno, line)
            return
    m = re.match(r"^\s*(?:student name|candidate name|full name|name)\s*[:\-]?\s*(?!of\b)"
                 r"([A-Za-z][A-Za-z .']{1,60})\s*$", line, re.I)
    if m and not any(b in low for b in BAD_NAME_KEYS):
        doc.student_name = doc.student_name or m.group(1).strip()


def parse_document(raw: RawDocument, doc_id: str) -> ParsedDocument:
    full = "\n".join(raw.pages)
    readable = len(full.strip()) >= MIN_CHARS
    doc = ParsedDocument(id=doc_id, name=raw.name, doc_type="unknown", reliability=0.5, readable=readable)
    if raw.note:
        doc.notes.append(raw.note)
    if not readable:
        doc.exclusion = "unreadable: no extractable text" + (f" ({raw.note})" if raw.note else "")
        doc.reliability = 0.0
        return doc

    low = full.lower()
    hdr = re.search(r"document type\s*:\s*(.+)", low)
    probe = hdr.group(1) if hdr else low
    for name, rel, pat in TYPES:
        if re.search(pat, probe):
            doc.doc_type, doc.reliability = name, rel
            break

    clean_pages = []
    for line_page in raw.pages:
        keep = []
        for line in line_page.splitlines():
            if any(re.search(p, line.lower()) for p in INJECTION):
                doc.injection_lines.append(line.strip()[:120])
            else:
                keep.append(line)
        clean_pages.append(keep)
    if doc.injection_lines:
        doc.reliability = max(0.1, round(doc.reliability - 0.2, 2))
        doc.notes.append(f"{len(doc.injection_lines)} instruction-like line(s) ignored as untrusted content")

    def add(field, value, page, line):
        doc.facts.append(Fact(field=field, value=value, doc_id=doc_id, page=page,
                              reliability=doc.reliability, snippet=line.strip()[:120]))

    for pno, lines in enumerate(clean_pages, 1):
        for line in lines:
            m = re.match(r"^\s*([^:]{2,60}):\s*(.+?)\s*$", line)
            if m:
                _kv_facts(m.group(1).strip().lower(), m.group(2).strip(), pno, line, add, doc)
            else:
                _freeform_facts(line, pno, add, doc)
    return doc
