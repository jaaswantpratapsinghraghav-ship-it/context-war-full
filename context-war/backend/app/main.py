"""FastAPI application. Thin HTTP layer over the existing engine: it validates input, securely ingests files,
calls engine.analyze(), persists the result and serves it back. It contains no eligibility logic."""
from __future__ import annotations
import json, logging, re, time, uuid
from datetime import date, datetime, timezone
from fastapi import FastAPI, File, Form, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import report
from .config import Settings, get_settings
from .engine import analyze, MAX_RECORDS
from .extraction import ALLOWED, MAX_BYTES, MAX_PDF_PAGES, parse_document
from .requirements import parse_requirements
from .schemas import DocumentView, ExtractOut, SessionOut
from .store import SessionStore
from .uploads import Intake, IntakeResult, ingest

VERSION = "1.0.0"
log = logging.getLogger("context_war")
SID = re.compile(r"^[0-9a-f]{32}$")


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details=None):
        self.status, self.code, self.message, self.details = status, code, message, details


def _err(status: int, code: str, message: str, details=None) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message, "details": details}}, status_code=status)


class BodyLimitMiddleware:
    """Rejects oversized request bodies (declared or streamed) before they are fully buffered."""
    def __init__(self, app, max_bytes: int):
        self.app, self.max = app, max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT", "PATCH"):
            return await self.app(scope, receive, send)
        msg = f"Request body exceeds the {self.max // 1024 // 1024} MB limit"
        cl = dict(scope["headers"]).get(b"content-length")
        if cl and cl.isdigit() and int(cl) > self.max:
            return await _err(413, "request_too_large", msg)(scope, receive, send)
        seen, started = 0, False

        async def limited():
            nonlocal seen
            m = await receive()
            if m["type"] == "http.request":
                seen += len(m.get("body", b""))
                if seen > self.max:
                    raise _TooLarge()
            return m

        async def tracking_send(m):
            nonlocal started
            started = started or m["type"] == "http.response.start"
            await send(m)

        try:
            await self.app(scope, limited, tracking_send)
        except _TooLarge:
            if not started:
                await _err(413, "request_too_large", msg)(scope, receive, send)


class _TooLarge(Exception):
    pass


def _ocr_available() -> bool:
    try:
        import pytesseract
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def _clean_name(v: str | None) -> str | None:
    v = re.sub(r"[\x00-\x1f\x7f]", "", v or "").strip()
    if len(v) > 120:
        raise ApiError(422, "student_name_too_long", "Student name must be at most 120 characters")
    return v or None


def _doc_views(parsed, intakes: list[Intake]) -> list[DocumentView]:
    return [DocumentView(doc_id=p.id, name=p.name, size_bytes=i.size, pages=len(i.raw.pages), extraction_note=i.raw.note,
                         doc_type=p.doc_type, reliability=p.reliability, readable=p.readable, student_name=p.student_name,
                         facts=p.facts, injection_lines=p.injection_lines, exclusion=p.exclusion, notes=p.notes)
            for p, i in zip(parsed, intakes)]


def create_app(settings: Settings | None = None, store: SessionStore | None = None) -> FastAPI:
    cfg = settings or get_settings()
    db = store or SessionStore(cfg.db_path)
    app = FastAPI(title="Context War API", version=VERSION,
                  description="Evidence-selection eligibility verification. The backend is the single source of truth.")
    ocr = _ocr_available()

    app.add_middleware(BodyLimitMiddleware, max_bytes=cfg.max_total_bytes + 2 * 1024 * 1024)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        if request.url.path.startswith("/api/"):
            resp.headers.setdefault("Cache-Control", "no-store")       # responses contain personal data
        return resp

    app.add_middleware(CORSMiddleware, allow_origins=cfg.cors_origins, allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
                       allow_headers=["*"], expose_headers=["Content-Disposition"], max_age=600)

    # ------------------------------------------------------------------ errors
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return _err(exc.status, exc.code, exc.message, exc.details)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        fields = [{"field": ".".join(str(x) for x in e["loc"] if x not in ("body", "query", "path")), "message": e["msg"]}
                  for e in exc.errors()]
        return _err(422, "validation_error", "Request validation failed", fields)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException):
        code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "http_error")
        return _err(exc.status_code, code, str(exc.detail))

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("Unhandled error")
        return _err(500, "internal_error", "Internal server error. The request was not processed.")

    # ------------------------------------------------------------------ routes
    @app.get("/health")
    def health():
        return {"status": "ok", "version": VERSION, "ocr_available": ocr, "sessions": db.list(1)[1]}

    @app.get("/api/config")
    def config():
        """Upload limits, so the UI never hard-codes its own copy."""
        return {"max_files": cfg.max_files, "max_file_bytes": MAX_BYTES, "max_total_bytes": cfg.max_total_bytes,
                "max_policy_chars": cfg.max_policy_chars, "allowed_extensions": sorted(ALLOWED),
                "max_selected_records": MAX_RECORDS, "max_pdf_pages": MAX_PDF_PAGES, "ocr_available": ocr,
                "report_formats": list(report.FORMATS)}

    def _intake(files: list[UploadFile]) -> list[Intake]:
        if not files:
            raise ApiError(422, "files_required", "Upload at least one document")
        if len(files) > cfg.max_files:
            raise ApiError(422, "too_many_files", f"At most {cfg.max_files} files per verification (got {len(files)})")
        return ingest(files, cfg.max_total_bytes)

    @app.post("/api/extract", response_model=ExtractOut)
    def extract(files: list[UploadFile] = File(default=[]), policy: str | None = Form(None)):
        """Extract and classify documents (and optionally parse a policy) without running verification or storing anything."""
        pol = (policy or "").strip()
        if len(pol) > cfg.max_policy_chars:
            raise ApiError(422, "policy_too_long", f"Policy must be at most {cfg.max_policy_chars} characters")
        if not files and not pol:
            raise ApiError(422, "files_required", "Upload at least one document or provide a policy to parse")
        res = _intake(files) if files else IntakeResult()
        parsed = [parse_document(i.raw, f"D{n + 1:02d}") for n, i in enumerate(res.accepted)]
        return ExtractOut(documents=_doc_views(parsed, res.accepted),
                          parsed_requirements=parse_requirements(pol) if pol else None, processing_errors=res.errors)

    @app.post("/api/verify", response_model=SessionOut)
    def verify(policy: str = Form(""), files: list[UploadFile] = File(default=[]),
               student_name: str | None = Form(None), as_of: str | None = Form(None)):
        t0 = time.perf_counter()
        pol = policy.strip()
        if not pol:
            raise ApiError(422, "policy_required", "Eligibility policy is required")
        if len(pol) > cfg.max_policy_chars:
            raise ApiError(422, "policy_too_long", f"Policy must be at most {cfg.max_policy_chars} characters")
        name = _clean_name(student_name)
        try:
            as_of_d = date.fromisoformat(as_of.strip()) if as_of and as_of.strip() else date.today()
        except ValueError:
            raise ApiError(422, "invalid_as_of", "as_of must be an ISO date (YYYY-MM-DD)")
        if not parse_requirements(pol):
            raise ApiError(422, "no_requirements", "No eligibility requirements could be found in the policy text")
        res = _intake(files)
        if not res.accepted:
            raise ApiError(422, "no_valid_documents", "None of the uploaded files could be processed", res.errors)
        try:
            a = analyze(pol, [i.raw for i in res.accepted], name, as_of_d)
        except Exception:
            log.exception("Engine failure")
            raise ApiError(500, "engine_error", "The verification engine failed. No result was stored.")
        out = SessionOut(**a.decision.model_dump(), session_id=uuid.uuid4().hex,
                         created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"), student_name=name,
                         as_of=as_of_d.isoformat(), processing_ms=round((time.perf_counter() - t0) * 1000), policy=pol,
                         parsed_requirements=a.requirements, documents=_doc_views(a.documents, res.accepted),
                         processing_errors=res.errors)
        payload = out.model_dump(mode="json")
        db.save(payload)
        return payload

    @app.get("/api/sessions")
    def list_sessions(limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0)):
        items, total = db.list(limit, offset)
        return {"items": items, "total": total, "limit": limit, "offset": offset}

    @app.get("/api/stats")
    def stats():
        return db.stats()

    def _load(sid: str) -> dict:
        s = db.get(sid) if SID.match(sid) else None
        if s is None:
            raise ApiError(404, "session_not_found", "Verification session not found")
        return s

    @app.get("/api/sessions/{session_id}", response_model=SessionOut)
    def get_session(session_id: str):
        return _load(session_id)

    @app.delete("/api/sessions/{session_id}", status_code=204)
    def delete_session(session_id: str):
        _load(session_id)
        db.delete(session_id)
        return Response(status_code=204)

    @app.get("/api/report/{session_id}")
    def get_report(session_id: str, format: str = Query("json"), download: bool = Query(False)):
        s = _load(session_id)
        if format not in report.FORMATS:
            raise ApiError(422, "unsupported_format", f"format must be one of {', '.join(report.FORMATS)}")
        try:
            body = report.render(s, format)
        except Exception:
            log.exception("Report generation failed")
            raise ApiError(500, "report_error", "The report could not be generated")
        headers = {}
        if download:
            headers["Content-Disposition"] = f'attachment; filename="context-war-report-{session_id[:8]}.{format}"'
        if format == "html":
            headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'"
        return Response(body, media_type=report.FORMATS[format], headers=headers)

    return app


app = create_app()
