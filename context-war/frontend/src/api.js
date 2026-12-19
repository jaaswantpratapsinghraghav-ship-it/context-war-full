// Thin client for the FastAPI backend. It contains no verification logic: the backend is the source of truth.
const BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, { status = 0, code = "unknown", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, options);
  } catch {
    throw new ApiError("Cannot reach the verification server. Check that the backend is running and your connection is up.", { code: "network_error" });
  }
  if (!res.ok) {
    let body = null;
    try { body = await res.json(); } catch { /* non-JSON error body */ }
    const e = body && body.error;
    const fallback = res.status >= 500
      ? `The verification server is unavailable or still starting up (HTTP ${res.status}). Wait a moment and try again.`
      : `The server returned an unexpected response (HTTP ${res.status}).`;
    throw new ApiError(e?.message || fallback, {
      status: res.status, code: e?.code || "http_error", details: e?.details ?? null,
    });
  }
  return res;
}

const json = async (path, options) => (await request(path, options)).json();

export const api = {
  health: () => json("/health"),
  config: () => json("/api/config"),
  stats: () => json("/api/stats"),
  sessions: ({ limit = 10, offset = 0 } = {}) => json(`/api/sessions?limit=${limit}&offset=${offset}`),
  session: (id) => json(`/api/sessions/${encodeURIComponent(id)}`),
  deleteSession: async (id) => { await request(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }); },

  extract: ({ files = [], policy = "" } = {}) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f, f.name));
    if (policy) fd.append("policy", policy);
    return json("/api/extract", { method: "POST", body: fd });
  },

  verify: ({ policy, files, studentName, asOf }) => {
    const fd = new FormData();
    fd.append("policy", policy);
    files.forEach((f) => fd.append("files", f, f.name));
    if (studentName) fd.append("student_name", studentName);
    if (asOf) fd.append("as_of", asOf);
    return json("/api/verify", { method: "POST", body: fd });
  },

  report: async (id, format) => {
    const res = await request(`/api/report/${encodeURIComponent(id)}?format=${format}&download=true`);
    return { blob: await res.blob(), filename: `context-war-report-${id.slice(0, 8)}.${format}` };
  },
};

export function saveBlob({ blob, filename }) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
