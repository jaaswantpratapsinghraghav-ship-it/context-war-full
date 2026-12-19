import { Badge } from "./ui.jsx";
import { VERDICT, STATUS, TONE_TEXT } from "../lib/format.js";

export function VerdictBadge({ verdict }) {
  const v = VERDICT[verdict] || { label: verdict, tone: "neutral" };
  return <Badge tone={v.tone}>{v.label}</Badge>;
}

export function StatusBadge({ status }) {
  const s = STATUS[status] || { label: status, tone: "neutral" };
  return <Badge tone={s.tone}><span className="size-1.5 rounded-full bg-current" />{s.label}</Badge>;
}

/** One cited piece of evidence: document, page, extracted value, verbatim line. */
export function EvidenceItem({ ev }) {
  const tone = ev.satisfies === true ? "ok" : ev.satisfies === false ? "bad" : "neutral";
  return (
    <li className="rounded-lg bg-paper px-3 py-2 text-sm" data-testid="evidence-item">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{ev.doc_id}</span>
        <span className="text-ink-2">{ev.doc_name}</span>
        <span className="rounded bg-white px-1.5 py-0.5 text-xs text-ink-2 ring-1 ring-line">page {ev.page}</span>
        {ev.satisfies != null && <span className={`ml-auto text-xs font-medium ${TONE_TEXT[tone]}`}>{ev.satisfies ? "meets rule" : "does not meet rule"}</span>}
      </div>
      <p className="mt-1 truncate font-mono text-xs text-ink-2" title={ev.snippet}>“{ev.snippet}”</p>
    </li>
  );
}

/** Five slots. Filled slots equal the records the backend selected; the cap itself comes from /api/config. */
export function EvidenceTray({ selected, max }) {
  return (
    <div>
      <div className="flex items-center gap-1.5" role="img" aria-label={`${selected.length} of ${max} evidence slots used`}>
        {Array.from({ length: max }, (_, i) => (
          <div key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-line">
            {i < selected.length && <div className="slot-fill h-full rounded-full bg-gradient-to-r from-violet to-blue" style={{ animationDelay: `${i * 70}ms` }} />}
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-ink-2"><span className="tabular font-medium text-ink">{selected.length} of {max}</span> records used</p>
    </div>
  );
}
