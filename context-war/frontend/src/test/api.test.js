import { describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api.js";
import { failJson, reply } from "./utils.jsx";

describe("api client", () => {
  it("maps backend error envelopes to ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => failJson(422, "policy_required", "Eligibility policy is required", [{ field: "policy", message: "x" }])));
    const e = await api.verify({ policy: "", files: [] }).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.code, e.message, e.details]).toEqual([422, "policy_required", "Eligibility policy is required", [{ field: "policy", message: "x" }]]);
  });
  it("reports network failures distinctly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(api.health()).rejects.toMatchObject({ code: "network_error" });
  });
  it("handles non-JSON error bodies", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => { throw new Error("not json"); } })));
    await expect(api.stats()).rejects.toMatchObject({ status: 503, message: expect.stringContaining("unavailable") });
  });
  it("encodes session ids in URLs", async () => {
    const f = vi.fn(async () => reply({})); vi.stubGlobal("fetch", f);
    await api.session("a/b"); expect(f.mock.calls[0][0]).toBe("/api/sessions/a%2Fb");
  });
});
