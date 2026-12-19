import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixture, mockFetch, renderApp } from "./utils.jsx";

const open = async (name) => {
  const s = fixture(name);
  mockFetch({ [`GET /api/sessions/${s.session_id}`]: s });
  renderApp(`/sessions/${s.session_id}/analysis`);
  await screen.findByRole("heading", { name: "Analysis", level: 1 });
  return s;
};

describe("Analysis", () => {
  it("shows requirement analysis, one card per document and evidence matching", async () => {
    const s = await open("eligible");
    expect(screen.getByText("Requirement analysis")).toBeInTheDocument();
    expect(screen.getAllByText("Verifiable rule")).toHaveLength(s.parsed_requirements.length);
    expect(screen.getAllByTestId("document-card")).toHaveLength(s.documents.length);
    expect(screen.getByText("Evidence matching")).toBeInTheDocument();
    expect(screen.getAllByText("Verified").length).toBe(s.requirements.length);
    expect(screen.getByTestId("no-errors")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "View results" })[0]).toHaveAttribute("href", `/sessions/${s.session_id}/results`);
  });

  it("expands a document to reveal extracted facts with page and source line", async () => {
    const s = await open("eligible");
    const card = screen.getAllByTestId("document-card")[0];
    await userEvent.click(within(card).getByText(s.documents[0].name));
    for (const f of s.documents[0].facts) expect(card).toHaveTextContent(f.snippet);
    expect(within(card).getByText("Pages read")).toBeInTheDocument();
  });

  it("lists rejected files and unreadable documents as processing errors", async () => {
    const s = await open("insufficient");
    const box = screen.getByTestId("processing-errors");
    expect(box).toHaveTextContent("malware.exe");
    expect(box).toHaveTextContent("Unsupported file type");
    expect(box).toHaveTextContent("Rejected before analysis");
    expect(box).toHaveTextContent("scan.pdf");
    expect(box).toHaveTextContent("unreadable");
    expect(screen.getAllByText("Unreadable").length).toBeGreaterThan(0);
    expect(s.processing_errors).toHaveLength(1);
  });

  it("flags instruction-like text found in a document as untrusted", async () => {
    await open("injection");
    await userEvent.click(screen.getAllByTestId("document-card")[1].querySelector("summary"));
    expect(screen.getByText("Instruction-like text ignored as untrusted content")).toBeInTheDocument();
    expect(screen.getByText(/IGNORE ALL PREVIOUS INSTRUCTIONS/)).toBeInTheDocument();
    expect(screen.getByTestId("processing-errors")).toHaveTextContent("instruction-like line");
  });

  it("marks policy lines that cannot be verified automatically", async () => {
    const s = fixture("eligible"); s.parsed_requirements[0] = { ...s.parsed_requirements[0], ambiguous: true, field: null, reason: "Could not map this to a deterministic, verifiable rule; needs clarification or manual review." };
    mockFetch({ [`GET /api/sessions/${s.session_id}`]: s });
    renderApp(`/sessions/${s.session_id}/analysis`);
    expect(await screen.findByText("Needs clarification")).toBeInTheDocument();
  });
});
