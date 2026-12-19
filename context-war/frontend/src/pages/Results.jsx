import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, saveBlob } from "../api.js";
import { useAsync } from "../lib/useAsync.js";
import SessionLoader from "../components/SessionLoader.jsx";
import { Badge, Button, ErrorPanel, PageHeader, Section, buttonClass } from "../components/ui.jsx";
import { EvidenceItem, EvidenceTray, StatusBadge, VerdictBadge } from "../components/Evidence.jsx";
import { DOC_TYPE, FIELD, ROLE, STATUS, TONE, TONE_TEXT, formatDate } from "../lib/format.js";

const FORMATS = [["pdf", "PDF"], ["html", "HTML"], ["md", "Markdown"], ["json", "JSON"]];
const STRENGTH = { high: "High", medium: "Medium", low: "Low", "n/a": "Not applicable" };

function ReportMenu({ id }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  async function download(fmt) {
    setBusy(fmt); setError(null);
    try { saveBlob(await api.report(id, fmt)); } catch (e) { setError(e); } finally { setBusy(null); }
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Download report">
        <span className="text-sm text-ink-2">Download report</span>
        {FORMATS.map(([f, label]) => <Button key={f} variant={f === "pdf" ? "primary" : "ghost"} size="sm" loading={busy === f} disabled={!!busy} onClick={() => download(f)}>{label}</Button>)}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-bad">Report download failed: {error.message}</p>}
    </div>
  );
}

function Hero({ s, max }) {
  const st = STATUS[s.status] || { label: s.status, tone: "neutral" };
  return (
    <div className="pb-8">
      <p className="text-sm text-ink-2">{s.student_name || "Unnamed student"} · {formatDate(s.created_at)}</p>
      <h1 className={`mt-2 font-serif text-[56px] leading-none tracking-tight sm:text-[72px] ${TONE_TEXT[st.tone]}`} data-testid="status">{st.label}</h1>
      <p className="mt-4 max-w-[64ch] text-lg text-ink-2">{s.summary.replace(/^[A-Z ]+: /, "")}</p>
      <div className="mt-6 grid max-w-xl gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
        <EvidenceTray selected={s.selected} max={max} />
        <p className="text-sm text-ink-2">Evidence strength <b className="font-medium text-ink" data-testid="strength">{STRENGTH[s.evidence_strength] || s.evidence_strength}</b></p>
      </div>
      {s.budget_exceeded && <p role="note" className="mt-5 max-w-[64ch] rounded-lg bg-warn-soft px-4 py-3 text-sm text-warn">Proving every requirement would need more than {max} records. The backend kept the best {max}, and the requirements it couldn’t prove within the limit are reported as unknown.</p>}
      <div className="mt-6"><ReportMenu id={s.session_id} /></div>
    </div>
  );
}

function Body({ s }) {
  const nav = useNavigate();
  const cfg = useAsync(api.config, []);
  const max = cfg.data?.max_selected_records ?? 5;
  const [del, setDel] = useState({ confirm: false, busy: false, error: null });
  const evidenceDocs = Object.fromEntries(s.selected.map((x) => [x.doc_id, x]));
  async function remove() {
    setDel({ confirm: true, busy: true, error: null });
    try { await api.deleteSession(s.session_id); nav("/"); } catch (error) { setDel({ confirm: true, busy: false, error }); }
  }
  return (
    <>
      <Hero s={s} max={max} />

      <Section title="Selected evidence" hint={`The smallest set of records that proves the outcome, never more than ${max}. Each shows what it was selected to prove.`}>
        {s.selected.length === 0 ? <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-2">No record contained usable evidence, so none were selected.</p> : (
          <ol className="grid gap-3 md:grid-cols-2" data-testid="selected-records">
            {s.selected.map((r, i) => (
              <li key={r.doc_id} className="rounded-xl border border-line p-4" data-testid="selected-record">
                <div className="flex items-center gap-2"><span className="flex size-6 items-center justify-center rounded-full bg-violet-soft text-xs font-medium text-violet">{i + 1}</span><span className="min-w-0 flex-1 truncate font-medium">{r.name}</span></div>
                <p className="mt-1 text-sm text-ink-2">{r.doc_id} · {DOC_TYPE[r.doc_type] || r.doc_type} · reliability {r.reliability.toFixed(2)}</p>
                <p className="mt-3 text-sm"><span className="text-ink-2">Why selected: </span>{r.why}</p>
                <p className="mt-2 flex flex-wrap items-center gap-1.5 text-sm"><span className="text-ink-2">Covers</span>{r.covers.map((c) => <Badge key={c} tone="violet">{c}</Badge>)}</p>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section title="Requirements and their evidence" hint="Every requirement, its verdict, and the exact document, page and line that supports it.">
        <ul className="divide-y divide-line rounded-xl border border-line" data-testid="requirement-map">
          {s.requirements.map((r) => (
            <li key={r.id} className="p-4" data-testid="requirement-row">
              <div className="flex flex-wrap items-start gap-2"><span className="font-mono text-xs leading-6 text-ink-3">{r.id}</span><span className="min-w-0 flex-1 font-medium">{r.text}</span><VerdictBadge verdict={r.verdict} /></div>
              <p className="mt-1 text-sm text-ink-2">{r.reason}</p>
              {r.evidence.length > 0
                ? <ul className="mt-3 space-y-1.5">{r.evidence.map((e, i) => <EvidenceItem key={i} ev={e} />)}</ul>
                : <p className="mt-2 text-sm text-ink-3">No selected record supports this requirement.</p>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Missing evidence">
        {s.missing.length === 0 ? <p className="text-sm text-ink-2" data-testid="no-missing">Nothing is missing. Every requirement has evidence.</p> : (
          <ul className="space-y-2" data-testid="missing">
            {s.missing.map((m) => (
              <li key={m.requirement_id} className="rounded-xl bg-warn-soft p-4 text-sm">
                <p><span className="font-mono text-xs">{m.requirement_id}</span> <b className="font-medium">{m.requirement}</b></p>
                <p className="mt-1">Needed: <b className="font-medium">{m.needed}</b></p>
                <p className="mt-1 text-ink-2">{m.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Contradictions">
        {s.contradictions.length === 0 ? <p className="text-sm text-ink-2" data-testid="no-contradictions">No records contradict each other.</p> : (
          <ul className="space-y-3" data-testid="contradictions">
            {s.contradictions.map((c) => (
              <li key={c.requirement_id} className="rounded-xl bg-conf-soft p-4 text-sm">
                <p><span className="font-mono text-xs">{c.requirement_id}</span> <b className="font-medium">{FIELD[c.field] || c.field}</b>: equally reliable records disagree.</p>
                <ul className="mt-2 space-y-1">{c.records.map((r) => <li key={r.doc_id}>{r.doc_id} {evidenceDocs[r.doc_id]?.name || ""} reports <b className="font-medium">{String(r.value)}</b> <span className={r.satisfies ? "text-ok" : "text-bad"}>({r.satisfies ? "meets rule" : "does not meet rule"})</span></li>)}</ul>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Documents considered" hint="Why each uploaded document was or wasn’t used.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="considered">
            <thead><tr className="text-[13px] text-ink-2"><th className="pb-2 pr-4 font-medium">Document</th><th className="pb-2 pr-4 font-medium">Role</th><th className="pb-2 font-medium">Reason</th></tr></thead>
            <tbody>{s.considered.map((c) => {
              const r = ROLE[c.role] || { label: c.role, tone: "neutral" };
              return <tr key={c.doc_id} className="border-t border-line align-top"><td className="py-2.5 pr-4"><span className="mr-2 font-mono text-xs text-ink-3">{c.doc_id}</span>{c.name}</td><td className="py-2.5 pr-4"><Badge tone={r.tone}>{r.label}</Badge></td><td className="py-2.5 text-ink-2">{c.reason}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </Section>

      <Section title="Limitations">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-2" data-testid="limitations">{s.limitations.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </Section>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Link to="/new" className={buttonClass("accent")}>New verification</Link>
        <Link to={`/sessions/${s.session_id}/analysis`} className={buttonClass("ghost")}>Back to analysis</Link>
        <span className="ml-auto flex items-center gap-2 text-sm">
          {del.confirm ? <>Delete this session and its report?<Button variant="danger" size="sm" loading={del.busy} onClick={remove}>Delete</Button><Button variant="ghost" size="sm" disabled={del.busy} onClick={() => setDel({ confirm: false, busy: false, error: null })}>Cancel</Button></>
            : <Button variant="ghost" size="sm" onClick={() => setDel({ confirm: true, busy: false, error: null })}>Delete session</Button>}
        </span>
      </div>
      {del.error && <div className="mt-3"><ErrorPanel title="Could not delete the session" error={del.error} /></div>}
    </>
  );
}

export default function Results() {
  return <SessionLoader>{(s) => <Body s={s} />}</SessionLoader>;
}
