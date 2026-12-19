import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { calls, failJson, fixture, mockFetch, renderApp, reply } from "./utils.jsx";

const open = async (name, extra = {}) => {
  const s = fixture(name);
  const f = mockFetch({ [`GET /api/sessions/${s.session_id}`]: s, ...extra });
  renderApp(`/sessions/${s.session_id}/results`);
  await screen.findByTestId("status");
  return { s, f };
};

describe("Results", () => {
  it.each([
    ["eligible", "Eligible"], ["not_eligible", "Not eligible"], ["insufficient", "Insufficient evidence"],
    ["conflicting", "Conflicting evidence"], ["injection", "Not eligible"], ["redundant", "Eligible"], ["budget", "Insufficient evidence"],
  ])("renders the backend decision for %s", async (name, label) => {
    const { s } = await open(name);
    expect(screen.getByTestId("status")).toHaveTextContent(new RegExp(`^${label}$`));
    expect(s.selected.length).toBeLessThanOrEqual(5);
    expect(screen.queryAllByTestId("selected-record")).toHaveLength(s.selected.length);
    expect(screen.getAllByTestId("requirement-row")).toHaveLength(s.requirements.length);
    expect(screen.getByTestId("strength")).toBeInTheDocument();
    for (const r of s.selected) expect(screen.getByText(r.why, { exact: false })).toBeInTheDocument();       // "why selected" is the engine's text
  });

  it("maps every requirement to document, page and source line", async () => {
    const { s } = await open("eligible");
    const rows = screen.getAllByTestId("requirement-row");
    s.requirements.forEach((r, i) => {
      const row = within(rows[i]);
      expect(row.getByText(r.text)).toBeInTheDocument();
      for (const e of r.evidence) { expect(rows[i]).toHaveTextContent(`page ${e.page}`); expect(rows[i]).toHaveTextContent(e.doc_name); expect(rows[i]).toHaveTextContent(e.snippet); }
    });
    expect(screen.getByTestId("no-missing")).toBeInTheDocument();
    expect(screen.getByTestId("no-contradictions")).toBeInTheDocument();
  });

  it("failed eligibility highlights the failed requirement", async () => {
    await open("not_eligible");
    expect(within(screen.getAllByTestId("requirement-row")[0]).getByText("Failed")).toBeInTheDocument();
    expect(screen.getByText(/does not meet rule/)).toBeInTheDocument();
  });

  it("insufficient evidence lists what is missing", async () => {
    const { s } = await open("insufficient");
    const missing = screen.getByTestId("missing");
    for (const m of s.missing) { expect(missing).toHaveTextContent(m.requirement); expect(missing).toHaveTextContent(m.needed); }
    expect(missing).toHaveTextContent("income certificate");
  });

  it("conflicting evidence shows the disagreeing records", async () => {
    const { s } = await open("conflicting");
    const box = screen.getByTestId("contradictions");
    expect(box).toHaveTextContent("equally reliable records disagree");
    for (const r of s.contradictions[0].records) expect(box).toHaveTextContent(r.doc_id);
    expect(box).toHaveTextContent("meets rule"); expect(box).toHaveTextContent("does not meet rule");
  });

  it("never shows more than five selected records and explains the budget limit", async () => {
    const { s } = await open("budget");
    expect(s.selected).toHaveLength(5);
    expect(screen.getAllByTestId("selected-record")).toHaveLength(5);
    expect(screen.getByRole("note")).toHaveTextContent("more than 5 records");
    expect(screen.getByLabelText("5 of 5 evidence slots used")).toBeInTheDocument();
  });

  it("redundant documents are explained in the considered table, not selected", async () => {
    const { s } = await open("redundant");
    const table = screen.getByTestId("considered");
    expect(within(table).getAllByRole("row")).toHaveLength(s.considered.length + 1);
    expect(table).toHaveTextContent("Redundant");
    expect(screen.getAllByTestId("selected-record").length).toBeLessThan(s.documents.length);
  });

  it("lists limitations from the backend", async () => {
    const { s } = await open("injection");
    for (const l of s.limitations) expect(screen.getByTestId("limitations")).toHaveTextContent(l);
    expect(screen.getByTestId("limitations")).toHaveTextContent("ignored as untrusted content");
  });

  it.each([["pdf", "PDF"], ["html", "HTML"], ["md", "Markdown"], ["json", "JSON"]])("downloads the %s report from the backend", async (fmt, label) => {
    const { s, f } = await open("eligible", {});
    f.mockImplementation(async (u, o = {}) => {
      const p = String(u);
      if (p.includes("/api/report/")) return reply("report-bytes");
      if (p.endsWith("/health")) return reply({ status: "ok", version: "1", ocr_available: true });
      if (p.endsWith("/api/config")) return reply(fixture("config"));
      return reply(s);
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await userEvent.click(screen.getByRole("button", { name: label }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const url = f.mock.calls.map(([u]) => String(u)).find((u) => u.includes("/api/report/"));
    expect(url).toBe(`/api/report/${s.session_id}?format=${fmt}&download=true`);
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("shows an error when report generation fails", async () => {
    const { s, f } = await open("eligible");
    const orig = f.getMockImplementation();
    f.mockImplementation(async (u, o) => (String(u).includes("/api/report/") ? failJson(500, "report_error", "The report could not be generated") : orig(u, o)));
    await userEvent.click(screen.getByRole("button", { name: "PDF" }));
    expect(await screen.findByText(/Report download failed: The report could not be generated/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PDF" })).toBeEnabled();
  });

  it("handles a missing session and server errors", async () => {
    mockFetch({ [`GET /api/sessions/${"0".repeat(32)}`]: failJson(404, "session_not_found", "Verification session not found") });
    renderApp(`/sessions/${"0".repeat(32)}/results`);
    expect(await screen.findByText("Session not found")).toBeInTheDocument();
  });

  it("shows a retryable error when the session cannot be loaded", async () => {
    const s = fixture("eligible"); let ok = false;
    mockFetch({ [`GET /api/sessions/${s.session_id}`]: () => (ok ? reply(s) : failJson(500, "internal_error", "Internal server error.")) });
    renderApp(`/sessions/${s.session_id}/results`);
    expect(await screen.findByText("Could not load this session")).toBeInTheDocument();
    ok = true; await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("status")).toBeInTheDocument();
  });

  it("deletes the session and returns to the dashboard", async () => {
    const s = fixture("eligible");
    const f = mockFetch({ [`GET /api/sessions/${s.session_id}`]: s, [`DELETE /api/sessions/${s.session_id}`]: reply(null, 204),
                          "GET /api/stats": fixture("empty_stats"), "GET /api/sessions": { items: [], total: 0 } });
    renderApp(`/sessions/${s.session_id}/results`);
    await userEvent.click(await screen.findByRole("button", { name: "Delete session" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No verifications yet")).toBeInTheDocument();
    expect(calls(f, "DELETE", `/api/sessions/${s.session_id}`)).toHaveLength(1);
  });
});
