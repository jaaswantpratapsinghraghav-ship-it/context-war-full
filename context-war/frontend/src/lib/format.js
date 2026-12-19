// Presentation helpers only. Nothing here decides eligibility.
export const STATUS = {
  "ELIGIBLE": { label: "Eligible", tone: "ok" },
  "NOT ELIGIBLE": { label: "Not eligible", tone: "bad" },
  "INSUFFICIENT EVIDENCE": { label: "Insufficient evidence", tone: "warn" },
  "CONFLICTING EVIDENCE": { label: "Conflicting evidence", tone: "conf" },
};
export const VERDICT = {
  verified: { label: "Verified", tone: "ok" },
  failed: { label: "Failed", tone: "bad" },
  unknown: { label: "Unknown", tone: "warn" },
  conflicting: { label: "Conflicting", tone: "conf" },
};
export const ROLE = {
  selected: { label: "Selected", tone: "violet" },
  redundant: { label: "Redundant", tone: "neutral" },
  irrelevant: { label: "Irrelevant", tone: "neutral" },
  excluded: { label: "Excluded", tone: "bad" },
};
// Full class strings so Tailwind can see them.
export const TONE = {
  ok: "bg-ok-soft text-ok", bad: "bg-bad-soft text-bad", warn: "bg-warn-soft text-warn",
  conf: "bg-conf-soft text-conf", violet: "bg-violet-soft text-violet", neutral: "bg-paper text-ink-2",
};
export const TONE_TEXT = { ok: "text-ok", bad: "text-bad", warn: "text-warn", conf: "text-conf" };
export const TONE_BAR = { ok: "bg-ok", bad: "bg-bad", warn: "bg-warn", conf: "bg-conf" };

export const DOC_TYPE = {
  academic_transcript: "Academic transcript", income_certificate: "Income certificate",
  enrollment_certificate: "Enrollment certificate", identity_document: "Identity document",
  self_declaration: "Self-declaration", unknown: "Unrecognised type",
};
export const FIELD = {
  marks_percent: "Aggregate marks", annual_income: "Annual income", course: "Course", status: "Enrollment status",
  age: "Age", attendance_percent: "Attendance", dob: "Date of birth",
};
const OP = { ">=": "at least", ">": "above", "<=": "at most", "<": "below", "==": "is", in: "one of" };

export function describeRule(req) {
  if (req.ambiguous || !req.field) return null;
  const v = Array.isArray(req.value) ? req.value.join(", ") : req.value;
  return `${FIELD[req.field] || req.field} ${OP[req.op] || req.op} ${typeof v === "number" ? v.toLocaleString("en-IN") : v}`;
}

export function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
export function formatDate(iso) {
  if (!iso) return "–";
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function formatDuration(ms) {
  if (ms == null) return "–";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
export const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);
