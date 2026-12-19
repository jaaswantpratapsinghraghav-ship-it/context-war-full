import pytest
from evaluation.scenarios import SCENARIOS
from evaluation.runner import run, check
from app.extraction import extract_text
from app.selection import select_minimal
from app.requirements import parse_requirements


@pytest.mark.parametrize("s", SCENARIOS, ids=[s["name"] for s in SCENARIOS])
def test_scenario(s):
    assert check(s, run(s)) == []


def test_requirement_parsing():
    r = parse_requirements("Annual income below 5 lakh\nAge at most 30\nMinimum 60% marks")
    assert (r[0].field, r[0].op, r[0].value) == ("annual_income", "<", 500000)
    assert (r[1].field, r[1].op, r[1].value) == ("age", "<=", 30)
    assert (r[2].field, r[2].op, r[2].value) == ("marks_percent", ">=", 60.0)


def test_requirement_parsing_education_stage_is_marks():
    for line in ("Minimum 75% in 12th", "At least 60% in 10th boards", "Minimum 75% in intermediate",
                 "Minimum 50% in graduation"):
        r = parse_requirements(line)[0]
        assert (r.field, r.ambiguous) == ("marks_percent", False), line
    assert parse_requirements("Minimum 75% attendance")[0].field == "attendance_percent"
    assert parse_requirements("Be a good person")[0].ambiguous is True


def test_freeform_extraction_without_colons():
    from app.extraction import parse_document
    raw = extract_text("ocr.txt", ("Aggregate Percentage 82.5%\nAnnual Family Income Rs. 6,50,000\n"
                                   "Date of Birth 2005-03-10\nAttendance 88%\nCourse B.Tech Computer Science\n"
                                   "Status Active\nStudent Name Aarav Sharma\n").encode())
    doc = parse_document(raw, "D01")
    facts = {f.field: f.value for f in doc.facts}
    assert facts["marks_percent"] == 82.5 and facts["annual_income"] == 650000.0
    assert facts["dob"] == "2005-03-10" and facts["attendance_percent"] == 88.0
    assert facts["course"] == "B.Tech Computer Science" and facts["status"] == "active"
    assert doc.student_name == "Aarav Sharma"


def test_freeform_extraction_ignores_unrelated_lines():
    from app.extraction import parse_document
    raw = extract_text("noise.txt", ("Library card of Aarav Sharma. Valid until 2027. Member since 2023.\n"
                                     "Fee receipt\nAmount paid 45000\nReceipt no 99182\n").encode())
    doc = parse_document(raw, "D01")
    assert doc.facts == []


def test_selection_is_minimal_and_prefers_reliable():
    groups = [("a", {"x", "y"}, 1), ("b", {"y", "z"}, 1), ("c", {"w"}, 1)]
    sel, ok = select_minimal(groups, {"x": .9, "y": .9, "z": .9, "w": .9})
    assert ok and sel == ["w", "y"]


def test_injection_cannot_change_verdict():
    s = next(x for x in SCENARIOS if x["name"].startswith("8"))
    assert run(s).status.value == "NOT ELIGIBLE"


def test_file_validation():
    with pytest.raises(ValueError): extract_text("x.exe", b"abc")
    with pytest.raises(ValueError): extract_text("x.txt", b"a" * (6 * 1024 * 1024))


def test_pdf_extraction_roundtrip():
    fitz = pytest.importorskip("fitz")
    pdf = fitz.open(); pdf.new_page().insert_text((72, 72), "Annual Family Income: Rs. 4,00,000\nName: Test Student")
    raw = extract_text("cert.pdf", pdf.tobytes())
    assert "4,00,000" in raw.pages[0]
