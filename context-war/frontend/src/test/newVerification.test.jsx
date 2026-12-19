import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { calls, failJson, file, fixture, mockFetch, renderApp, reply } from "./utils.jsx";

const POLICY = "Minimum 75% marks\nIncome must not exceed Rs. 8 lakh";
const upload = (...f) => userEvent.upload(screen.getByTestId("file-input"), f);
const start = () => screen.getByRole("button", { name: /Start verification|Verifying/ });

async function setup(routes = {}) {
  const f = mockFetch(routes);
  renderApp("/new");
  await screen.findByTestId("file-input");
  return f;
}

describe("New verification", () => {
  it("requires a policy and at least one document before verification can start", async () => {
    await setup();
    expect(start()).toBeDisabled();
    expect(screen.getByText("Add a policy to continue.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Eligibility policy"), POLICY);
    expect(screen.getByText("Add at least one document.")).toBeInTheDocument();
    await upload(file("a.txt"));
    expect(start()).toBeEnabled();
  });

  it("accepts multiple documents, lets you remove one, and previews the selected file", async () => {
    await setup();
    await upload(file("income.txt", "Annual Family Income: Rs. 6,50,000"), file("marks.pdf", "%PDF-1.4", "application/pdf"), file("scan.png", "png", "image/png"));
    const list = screen.getByLabelText("Selected files");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(await screen.findByText(/Annual Family Income/)).toBeInTheDocument();              // text preview of the first file
    await userEvent.click(screen.getByRole("button", { name: "Preview marks.pdf" }));
    expect(screen.getByTitle("Preview of marks.pdf")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Preview scan.png" }));
    expect(screen.getByAltText("Preview of scan.png")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove marks.pdf" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });

  it("rejects unsupported, empty, oversized and duplicate files with a reason (limits come from /api/config)", async () => {
    await setup();
    const big = file("big.txt"); Object.defineProperty(big, "size", { value: 6 * 1024 * 1024 });
    const same = file("a.txt");
    // drag-and-drop bypasses the picker's accept filter, so the app's own check must catch bad files
    const dnd = userEvent.setup({ applyAccept: false });
    await dnd.upload(screen.getByTestId("file-input"), [file("virus.exe"), file("empty.txt", ""), big, same]);
    expect(screen.getByRole("alert")).toHaveTextContent("virus.exe: .exe files aren’t supported");
    expect(screen.getByRole("alert")).toHaveTextContent("empty.txt is empty");
    expect(screen.getByRole("alert")).toHaveTextContent("big.txt is 6.0 MB; the limit is 5.0 MB per file");
    expect(within(screen.getByLabelText("Selected files")).getAllByRole("listitem")).toHaveLength(1);
    await dnd.upload(screen.getByTestId("file-input"), same);
    expect(screen.getByRole("alert")).toHaveTextContent("a.txt is already added");
  });

  it("enforces the maximum number of files reported by the backend", async () => {
    await setup();
    await upload(...Array.from({ length: 14 }, (_, i) => file(`d${i}.txt`, "x".repeat(i + 10))));
    expect(within(screen.getByLabelText("Selected files")).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("at most 12 files");
  });

  it("sends policy, student name, date and every file to POST /api/verify, then opens the analysis", async () => {
    const session = fixture("eligible");
    const f = await setup({ "POST /api/verify": reply(session), [`GET /api/sessions/${session.session_id}`]: session });
    await userEvent.type(screen.getByLabelText("Eligibility policy"), POLICY);
    await userEvent.type(screen.getByLabelText(/Student name/), "Aarav Sharma");
    await userEvent.type(screen.getByLabelText(/Evaluate as of/), "2026-12-18");
    await upload(file("t.txt", "one"), file("i.txt", "two"));
    await userEvent.click(start());
    expect(await screen.findByRole("heading", { name: "Analysis", level: 1 })).toBeInTheDocument();
    const [[, opts]] = calls(f, "POST", "/api/verify");
    expect(opts.body.get("policy")).toBe(POLICY);
    expect(opts.body.get("student_name")).toBe("Aarav Sharma");
    expect(opts.body.get("as_of")).toBe("2026-12-18");
    expect(opts.body.getAll("files").map((x) => x.name)).toEqual(["t.txt", "i.txt"]);
  });

  it("shows a busy state while the backend works and prevents double submission", async () => {
    let release; const gate = new Promise((r) => (release = r));
    const sess = fixture("eligible");
    const f = await setup({ "POST /api/verify": async () => { await gate; return reply(sess); }, [`GET /api/sessions/${sess.session_id}`]: sess });
    await userEvent.type(screen.getByLabelText("Eligibility policy"), POLICY);
    await upload(file("t.txt"));
    await userEvent.click(start());
    expect(screen.getByRole("button", { name: "Verifying…" })).toBeDisabled();
    expect(screen.getByText(/Uploading, extracting and verifying/)).toBeInTheDocument();
    release();
    await screen.findByRole("heading", { name: "Analysis", level: 1 });
    expect(calls(f, "POST", "/api/verify")).toHaveLength(1);
  });

  it.each([
    ["validation error with per-file reasons", () => failJson(422, "no_valid_documents", "None of the uploaded files could be processed", [{ file: "x.docx", code: "unsupported_type", message: "Unsupported file type '.docx'" }]), /x\.docx: Unsupported file type/],
    ["policy rejected", () => failJson(422, "no_requirements", "No eligibility requirements could be found in the policy text"), /No eligibility requirements could be found/],
    ["engine failure", () => failJson(500, "engine_error", "The verification engine failed. No result was stored."), /verification engine failed/],
    ["server starting up (non-JSON 502)", () => reply("<html>Bad gateway</html>", 502), /unavailable or still starting up \(HTTP 502\)/],
  ])("surfaces API failure: %s", async (_n, handler, text) => {
    await setup({ "POST /api/verify": handler });
    await userEvent.type(screen.getByLabelText("Eligibility policy"), POLICY);
    await upload(file("t.txt"));
    await userEvent.click(start());
    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent("Verification didn’t run");
    expect(alert).toHaveTextContent(text);
    expect(start()).toBeEnabled();                                         // can retry without re-entering anything
    expect(screen.getByLabelText("Eligibility policy")).toHaveValue(POLICY);
    expect(screen.getByLabelText("Selected files")).toBeInTheDocument();
  });

  it("surfaces a network failure", async () => {
    const f = await setup({});
    f.mockImplementation(async (u, o) => { if (o?.method === "POST") throw new TypeError("Failed to fetch"); return reply({}); });
    await userEvent.type(screen.getByLabelText("Eligibility policy"), POLICY);
    await upload(file("t.txt"));
    await userEvent.click(start());
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot reach the verification server");
  });

  it("asks the backend how the policy is read (no parsing logic in the browser)", async () => {
    const f = await setup({ "POST /api/extract": reply(fixture("policy_check")) });
    await userEvent.type(screen.getByLabelText("Eligibility policy"), POLICY);
    await userEvent.click(screen.getByRole("button", { name: "Check how the policy is read" }));
    const list = await screen.findByTestId("policy-check");
    expect(within(list).getAllByRole("listitem").length).toBe(fixture("policy_check").parsed_requirements.length);
    expect(list).toHaveTextContent("Understood as: Aggregate marks at least 75");
    expect(list).toHaveTextContent("Can’t be verified automatically");
    expect(calls(f, "POST", "/api/extract")[0][1].body.get("policy")).toBe(POLICY);
  });

  it("shows server-side extraction for a file on request", async () => {
    await setup({ "POST /api/extract": reply(fixture("extract_income")) });
    await upload(file("income.txt"));
    await userEvent.click(screen.getByRole("button", { name: "Check what the server extracts" }));
    const box = await screen.findByTestId("extraction-summary");
    expect(box).toHaveTextContent("Income certificate");
    expect(box).toHaveTextContent("Annual income: 650000");
    expect(box).toHaveTextContent("page 1");
  });

  it("explains when the server config cannot be loaded", async () => {
    mockFetch({ "GET /api/config": () => failJson(500, "internal_error", "Internal server error.") });
    renderApp("/new");
    expect(await screen.findByText("Can’t reach the verification server")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
