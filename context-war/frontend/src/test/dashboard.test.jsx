import { screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { calls, failJson, fixture, mockFetch, renderApp, reply } from "./utils.jsx";

describe("Dashboard", () => {
  it("shows statistics exactly as returned by /api/stats and lists stored sessions", async () => {
    const stats = fixture("stats"), sessions = fixture("sessions");
    mockFetch({ "GET /api/stats": stats, "GET /api/sessions": sessions });
    renderApp("/");
    const strip = await screen.findByLabelText("Statistics");
    expect(within(strip).getByText(String(stats.total_sessions))).toBeInTheDocument();
    expect(within(strip).getByText(`${Math.round(stats.eligible_rate * 100)}%`)).toBeInTheDocument();
    expect(within(strip).getByText(String(stats.documents_processed))).toBeInTheDocument();
    expect(within(strip).getByText(`${stats.requirements_verified} of ${stats.requirements_total} requirements verified`)).toBeInTheDocument();
    const rows = await screen.findAllByRole("row");
    expect(rows).toHaveLength(sessions.items.length + 1);   // header + one per stored session
    expect(screen.getAllByText("Eligible").length).toBeGreaterThan(0);
    for (const l of screen.getAllByRole("link", { name: "New verification" })) expect(l).toHaveAttribute("href", "/new");
  });

  it("derives every figure from the API: changing the payload changes the screen", async () => {
    const stats = { ...fixture("stats"), total_sessions: 123, documents_processed: 4567, eligible_rate: 0.5, by_status: { ELIGIBLE: 60, "NOT ELIGIBLE": 63 } };
    mockFetch({ "GET /api/stats": stats, "GET /api/sessions": { items: [], total: 0, limit: 10, offset: 0 } });
    renderApp("/");
    const strip = await screen.findByLabelText("Statistics");
    expect(within(strip).getByText("123")).toBeInTheDocument();
    expect(within(strip).getByText("4567")).toBeInTheDocument();
    expect(within(strip).getByText("50%")).toBeInTheDocument();
  });

  it("shows an empty state with a call to action when nothing is stored", async () => {
    mockFetch({ "GET /api/stats": fixture("empty_stats"), "GET /api/sessions": { items: [], total: 0, limit: 10, offset: 0 } });
    renderApp("/");
    expect(await screen.findByText("No verifications yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a verification" })).toHaveAttribute("href", "/new");
    expect(screen.getAllByText("–").length).toBeGreaterThan(0);   // no invented numbers: rate and timing are unknown
  });

  it("shows loading skeletons first, then recovers from an API failure with Retry", async () => {
    let ok = false;
    mockFetch({ "GET /api/stats": () => (ok ? reply(fixture("stats")) : failJson(500, "internal_error", "Internal server error.")),
                "GET /api/sessions": () => (ok ? reply(fixture("sessions")) : failJson(500, "internal_error", "Internal server error.")) });
    renderApp("/");
    expect(await screen.findByText("Statistics unavailable")).toBeInTheDocument();
    expect(screen.getByText("Could not load sessions")).toBeInTheDocument();
    ok = true;
    await userEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await screen.findByLabelText("Statistics")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(await screen.findAllByRole("row")).not.toHaveLength(0);
  });

  it("reports an unreachable server", async () => {
    const f = mockFetch({});
    f.mockRejectedValue(new TypeError("Failed to fetch"));
    renderApp("/");
    expect((await screen.findAllByText(/Cannot reach the verification server/)).length).toBeGreaterThan(0);
  });

  it("deletes a session through the API after confirmation and refreshes statistics", async () => {
    const sessions = fixture("sessions"); const id = sessions.items[0].id;
    const f = mockFetch({ "GET /api/stats": fixture("stats"), "GET /api/sessions": sessions, [`DELETE /api/sessions/${id}`]: reply(null, 204) });
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: `Delete session ${id.slice(0, 8)}` }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls(f, "DELETE", `/api/sessions/${id}`)).toHaveLength(1));
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(sessions.items.length));   // one fewer data row
    expect(calls(f, "GET", "/api/stats").length).toBeGreaterThan(1);
  });

  it("loads more sessions with the correct offset", async () => {
    const all = fixture("sessions").items; const first = { items: all.slice(0, 3), total: 7, limit: 10, offset: 0 };
    const f = mockFetch({ "GET /api/stats": fixture("stats"), "GET /api/sessions": (u) => reply(String(u).includes("offset=3") ? { items: all.slice(3), total: 7 } : first) });
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(8));
    expect(f.mock.calls.some(([u]) => String(u).includes("offset=3"))).toBe(true);
  });
});
