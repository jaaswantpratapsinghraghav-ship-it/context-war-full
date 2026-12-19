"""Browser end-to-end run: real React UI -> real FastAPI backend -> real engine. Nothing is mocked.
Usage (needs Playwright; backend venv must have the backend deps):
    python3 e2e/e2e_workflow.py --venv-python /path/to/venv/bin/python
Screenshots land in e2e/screenshots/."""
import argparse, json, os, pathlib, re, signal, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright, expect

ROOT = pathlib.Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser(); ap.add_argument("--venv-python", default=sys.executable); ap.add_argument("--shots", default=str(ROOT / "e2e" / "screenshots"))
args = ap.parse_args()
SHOTS = pathlib.Path(args.shots); SHOTS.mkdir(parents=True, exist_ok=True)
POLICY = ("Minimum 75% aggregate marks\nAnnual family income must not exceed Rs. 8,00,000\n"
          "Must be enrolled in B.Tech program\nAge must be below 25 years\nMinimum 75% attendance\nStudent must be of good character")


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


def wait(url, t=40):
    end = time.time() + t
    while time.time() < end:
        try: urllib.request.urlopen(url, timeout=1); return
        except Exception: time.sleep(0.3)
    raise RuntimeError(f"timeout waiting for {url}")


tmp = pathlib.Path(tempfile.mkdtemp()); docs = tmp / "docs"
subprocess.run([args.venv_python, str(ROOT / "e2e" / "make_fixtures.py"), str(docs)], check=True)
api_port, ui_port = free_port(), free_port()
env = {**os.environ, "CONTEXT_WAR_DB": str(tmp / "e2e.db"), "VITE_DEV_API": f"http://127.0.0.1:{api_port}"}
backend = subprocess.Popen([args.venv_python, "-m", "uvicorn", "app.main:app", "--port", str(api_port)], cwd=ROOT / "backend", env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
frontend = subprocess.Popen(["npx", "vite", "--port", str(ui_port), "--strictPort"], cwd=ROOT / "frontend", env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{ui_port}"
checks = []


def ok(name):
    checks.append(name); print("PASS", name)


def api_json(path): return json.loads(urllib.request.urlopen(f"http://127.0.0.1:{api_port}{path}").read())


def run_verification(page, files, student="Aarav Sharma", policy=POLICY):
    page.goto(f"{BASE}/new")
    page.get_by_label("Eligibility policy").fill(policy)
    if student: page.get_by_label("Student name").fill(student)
    page.get_by_test_id("file-input").set_input_files([str(docs / f) for f in files])
    page.get_by_role("button", name="Start verification").click()
    page.wait_for_url(re.compile(r".*/analysis$"), timeout=60000)


try:
    wait(f"http://127.0.0.1:{api_port}/health"); wait(BASE)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1360, "height": 900}, device_scale_factor=1, accept_downloads=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)

        # 1. empty dashboard
        page.goto(BASE); expect(page.get_by_text("No verifications yet")).to_be_visible()
        expect(page.get_by_label("Statistics")).to_contain_text("Verifications"); expect(page.get_by_role("status").first).to_contain_text("API online")
        page.screenshot(path=SHOTS / "01-dashboard-empty.png"); ok("dashboard empty state from real (empty) store")

        # 2. new verification: multi-file preview + server-side extraction check + policy check
        page.goto(f"{BASE}/new")
        expect(page.get_by_role("button", name="Start verification")).to_be_disabled()
        page.get_by_label("Eligibility policy").fill(POLICY)
        page.get_by_label("Student name").fill("Aarav Sharma")
        page.get_by_test_id("file-input").set_input_files([str(docs / f) for f in ["transcript.pdf", "income.png", "enrollment.txt", "id.md", "malware.exe"]])
        expect(page.get_by_role("alert").filter(has_text="malware.exe")).to_be_visible()      # client-side mirror of server limits
        expect(page.get_by_label("Selected files").get_by_role("listitem")).to_have_count(4); ok("multiple upload, unsupported file rejected with reason")
        page.get_by_role("button", name="Check how the policy is read").click()
        expect(page.get_by_test_id("policy-check")).to_contain_text("Understood as: Aggregate marks at least 75"); expect(page.get_by_test_id("policy-check")).to_contain_text("Can’t be verified automatically"); ok("policy parsed by backend")
        page.get_by_role("button", name="Preview enrollment.txt").click(); expect(page.locator("pre")).to_contain_text("B.Tech Computer Science")
        page.get_by_role("button", name="Check what the server extracts").click()
        expect(page.get_by_test_id("extraction-summary")).to_contain_text("Enrollment certificate"); ok("document preview + server extraction")
        page.get_by_role("button", name="Preview income.png").click(); expect(page.get_by_role("img", name="Preview of income.png")).to_be_visible()
        expect(page.get_by_test_id("extraction-summary")).to_contain_text("Income certificate"); ok("image OCR through backend")
        page.screenshot(path=SHOTS / "02-new-verification.png", full_page=True)
        page.get_by_role("button", name="Start verification").click(); page.wait_for_url(re.compile(r".*/analysis$"), timeout=60000)

        # 3. analysis
        expect(page.get_by_role("heading", name="Analysis", exact=True)).to_be_visible()
        expect(page.get_by_test_id("document-card")).to_have_count(4)
        expect(page.get_by_text("Needs clarification", exact=True)).to_be_visible()                          # the 'good character' line
        page.get_by_test_id("document-card").first.locator("summary").click()
        page.screenshot(path=SHOTS / "03-analysis.png", full_page=True); ok("analysis page shows extraction, requirements, evidence matching")
        page.get_by_role("link", name="View results").first.click()

        # 4. results (policy has an ambiguous line -> INSUFFICIENT, which is the correct deterministic outcome)
        expect(page.get_by_test_id("status")).to_have_text("Insufficient evidence")
        expect(page.get_by_test_id("selected-record")).to_have_count(4)
        expect(page.get_by_test_id("missing")).to_contain_text("clarified requirement")
        page.screenshot(path=SHOTS / "04-results-insufficient.png", full_page=True); ok("ambiguous policy line -> insufficient, missing evidence listed")
        with page.expect_download() as d: page.get_by_role("button", name="PDF").click()
        dl = d.value; path = tmp / dl.suggested_filename; dl.save_as(path)
        assert path.read_bytes().startswith(b"%PDF") and dl.suggested_filename.endswith(".pdf"); ok("PDF report downloaded")
        with page.expect_download() as d: page.get_by_role("button", name="Markdown").click()
        d.value.save_as(tmp / "r.md"); assert "Selected evidence" in (tmp / "r.md").read_text(); ok("Markdown report downloaded")

        # 5. more sessions (policy without the ambiguous line)
        clean = "\n".join(POLICY.splitlines()[:5])
        run_verification(page, ["transcript.pdf", "income.png", "enrollment.txt", "id.md"], policy=clean); page.get_by_role("link", name="View results").first.click()
        expect(page.get_by_test_id("status")).to_have_text("Eligible"); expect(page.get_by_test_id("no-missing")).to_be_visible(); expect(page.get_by_test_id("no-contradictions")).to_be_visible()
        page.screenshot(path=SHOTS / "05-results-eligible.png", full_page=True); ok("successful verification: eligible")

        run_verification(page, ["transcript_low.txt", "income.png", "enrollment.txt", "id.md"], policy=clean); page.get_by_role("link", name="View results").first.click()
        expect(page.get_by_test_id("status")).to_have_text("Not eligible"); expect(page.get_by_test_id("requirement-row").first).to_contain_text("Failed"); ok("failed eligibility")

        run_verification(page, ["transcript.pdf", "income.png", "income_conflict.txt", "enrollment.txt", "id.md"], policy=clean); page.get_by_role("link", name="View results").first.click()
        expect(page.get_by_test_id("status")).to_have_text("Conflicting evidence"); expect(page.get_by_test_id("contradictions")).to_contain_text("equally reliable records disagree")
        page.screenshot(path=SHOTS / "06-results-conflict.png", full_page=True); ok("conflicting evidence")

        run_verification(page, ["transcript.pdf", "enrollment.txt", "id.md", "blank_scan.pdf", "broken.pdf"], policy=clean)
        expect(page.get_by_test_id("processing-errors")).to_contain_text("unreadable"); page.screenshot(path=SHOTS / "07-analysis-errors.png", full_page=True)
        page.get_by_role("link", name="View results").first.click()
        expect(page.get_by_test_id("status")).to_have_text("Insufficient evidence"); expect(page.get_by_test_id("missing")).to_contain_text("income certificate"); ok("unreadable documents reported, insufficient evidence")

        run_verification(page, ["transcript.pdf", "income_injected.txt", "enrollment.txt", "id.md"], policy=clean)
        expect(page.get_by_text("Instruction-like text ignored").first).to_be_hidden()   # collapsed
        page.get_by_test_id("document-card").nth(1).locator("summary").click(); expect(page.get_by_text("Instruction-like text ignored as untrusted content")).to_be_visible()
        page.get_by_role("link", name="View results").first.click()
        expect(page.get_by_test_id("status")).to_have_text("Not eligible"); ok("prompt injection ignored and flagged; real income value decides")

        run_verification(page, ["transcript.pdf", "income.png", "enrollment.txt", "id.md", "transcript_b.txt", "income_b.txt", "enrollment_b.txt", "id_b.txt"], policy=clean)
        page.get_by_role("link", name="View results").first.click()
        expect(page.get_by_test_id("status")).to_have_text("Eligible"); n = page.get_by_test_id("selected-record").count(); assert 1 <= n <= 4, n
        expect(page.get_by_test_id("considered")).to_contain_text("Redundant"); ok(f"8 relevant documents -> only {n} selected (max five)")

        # 6. dashboard statistics must equal the backend's own aggregates
        page.goto(BASE); stats = api_json("/api/stats")
        expect(page.get_by_label("Statistics")).to_contain_text(str(stats["total_sessions"]))
        assert stats["total_sessions"] == 7, stats
        text = page.get_by_label("Statistics").inner_text()
        assert f'{round(stats["eligible_rate"] * 100)}%' in text and str(stats["documents_processed"]) in text, (text, stats)
        expect(page.locator("tbody tr")).to_have_count(7); page.screenshot(path=SHOTS / "08-dashboard.png", full_page=True); ok("dashboard statistics equal /api/stats (derived from stored sessions)")

        # 7. delete from dashboard
        page.get_by_role("button", name=re.compile("^Delete session")).first.click(); page.get_by_role("button", name="Delete", exact=True).click()
        expect(page.locator("tbody tr")).to_have_count(6); assert api_json("/api/stats")["total_sessions"] == 6; ok("delete session updates list and stats")

        # 8. mobile layout
        m = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        m.goto(BASE); expect(m.get_by_role("heading", name="Verification sessions")).to_be_visible()
        assert m.evaluate("document.documentElement.scrollWidth") <= 392, "horizontal scroll on mobile dashboard"
        m.screenshot(path=SHOTS / "09-mobile-dashboard.png"); sid = api_json("/api/sessions")["items"][0]["id"]
        m.goto(f"{BASE}/sessions/{sid}/results"); expect(m.get_by_test_id("status")).to_be_visible()
        assert m.evaluate("document.documentElement.scrollWidth") <= 392, "horizontal scroll on mobile results"
        m.screenshot(path=SHOTS / "10-mobile-results.png", full_page=True); ok("mobile layout without horizontal scroll")

        # 9. unknown session, then backend outage
        page.goto(f"{BASE}/sessions/{'0' * 32}/results"); expect(page.get_by_text("Session not found")).to_be_visible(); ok("404 session handled")
        page.goto(f"{BASE}/new"); page.get_by_label("Eligibility policy").fill(clean); page.get_by_test_id("file-input").set_input_files([str(docs / "transcript.pdf")])
        backend.send_signal(signal.SIGTERM); backend.wait(timeout=10)
        page.get_by_role("button", name="Start verification").click()
        expect(page.get_by_role("alert").filter(has_text=re.compile("Cannot reach the verification server|verification server is unavailable"))).to_be_visible(); expect(page.get_by_role("button", name="Start verification")).to_be_enabled()
        page.screenshot(path=SHOTS / "11-api-failure.png"); ok("API outage shows actionable error and re-enables the form")
        page.goto(BASE); expect(page.get_by_text("Statistics unavailable")).to_be_visible(); expect(page.get_by_text("Could not load sessions")).to_be_visible(); ok("dashboard error states with retry")

        assert not errors, errors
        ok("no console/page errors")
        browser.close()
    print(f"\nE2E: {len(checks)} checks passed")
finally:
    for pr in (backend, frontend):
        try: pr.terminate(); pr.wait(timeout=5)
        except Exception: pr.kill()
