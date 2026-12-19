import io
import pytest
from fastapi.testclient import TestClient
from app.config import Settings
from app.main import create_app
from app.store import SessionStore


def make_pdf(text: str, pages: int = 1) -> bytes:
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz
    d = fitz.open()
    for _ in range(pages):
        pg = d.new_page()
        if text:
            y = 72
            for line in text.splitlines():
                pg.insert_text((72, y), line, fontsize=12); y += 18
    return d.tobytes()


def make_png(text: str) -> bytes:
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (1100, 60 + 50 * max(1, len(text.splitlines()))), "white")
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.load_default(size=32)
    except TypeError:
        font = ImageFont.load_default()
    y = 20
    for line in text.splitlines():
        d.text((30, y), line, fill="black", font=font); y += 50
    out = io.BytesIO(); img.save(out, "PNG"); return out.getvalue()


def up(name: str, data: bytes | str, ctype: str = "application/octet-stream"):
    return ("files", (name, data.encode() if isinstance(data, str) else data, ctype))


def make_client(**overrides) -> TestClient:
    cfg = Settings(db_path=":memory:", cors_origins=["http://localhost:5173"], **overrides)
    return TestClient(create_app(cfg, SessionStore(":memory:")), raise_server_exceptions=False)


@pytest.fixture
def client():
    return make_client()


POLICY = ("Minimum 75% aggregate marks\nAnnual family income must not exceed Rs. 8,00,000\n"
          "Must be enrolled in B.Tech program\nAge must be below 25 years\nMinimum 75% attendance")
TRANSCRIPT = "Document Type: Academic Transcript\nStudent Name: Aarav Sharma\nAggregate Percentage: 82.5%\n"
INCOME = "Document Type: Income Certificate\nName: Aarav Sharma\nAnnual Family Income: Rs. 6,50,000\n"
ENROLL = "Document Type: Enrollment Certificate\nStudent Name: Aarav Sharma\nCourse: B.Tech Computer Science\nStatus: Active\nAttendance: 88%\n"
IDDOC = "Document Type: Identity Document\nName: Aarav Sharma\nDate of Birth: 2005-03-10\n"


def verify(client, files, policy=POLICY, **data):
    return client.post("/api/verify", data={"policy": policy, **data}, files=files)
