import { Link } from "react-router-dom";
import SessionLoader from "../components/SessionLoader.jsx";
import { Badge, Meter, PageHeader, Section, buttonClass } from "../components/ui.jsx";
import { EvidenceItem, VerdictBadge } from "../components/Evidence.jsx";
import { DOC_TYPE, FIELD, ROLE, describeRule, formatBytes, formatDate, formatDuration } from "../lib/format.js";

function RequirementTable({ reqs }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr className="text-[13px] text-ink-2"><th className="pb-2 pr-4 font-medium">Policy line</th><th className="pb-2 font-medium">How the backend read it</th></tr></thead>
        <tbody>
          {reqs.map((r) => (
            <tr key={r.id} className="border-t border-line align-top">
              <td className="py-3 pr-4"><span className="mr-2 font-mono text-xs text-ink-3">{r.id}</span>{r.text}</td>
              <td className="py-3">{r.ambiguous || !r.field
                ? <><Badge tone="warn">Needs clarification</Badge><p className="mt-1 text-ink-2">{r.reason}</p></>
                : <><Badge tone="ok">Verifiable rule</Badge><p className="mt-1 text-ink-2">{describeRule(r)}</p></>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DocumentCard({ d, role }) {
  const r = ROLE[role?.role] || null;
  return (
    <details className="group rounded-xl border border-line open:bg-paper/50" data-testid="document-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
        <span className="font-mono text-xs text-ink-3">{d.doc_id}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
        <Badge tone={d.readable ? "neutral" : "bad"}>{d.readable ? (DOC_TYPE[d.doc_type] || d.doc_type) : "Unreadable"}</Badge>
        {r && <Badge tone={r.tone}>{r.label}</Badge>}
        <span className="text-xs text-ink-3 group-open:hidden">Details</span>
      </summary>
      <div className="space-y-4 border-t border-line px-4 py-4 text-sm">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-4">
          <div><dt className="text-ink-3">Size</dt><dd>{formatBytes(d.size_bytes)}</dd></div>
          <div><dt className="text-ink-3">Pages read</dt><dd>{d.pages}</dd></div>
          <div><dt className="text-ink-3">Student named</dt><dd>{d.student_name || "–"}</dd></div>
          <div><dt className="text-ink-3">Reliability</dt><dd className="tabular flex items-center gap-2">{d.reliability.toFixed(2)}<span className="w-16"><Meter value={d.reliability} /></span></dd></div>
        </dl>
        {role && <p className="text-ink-2">{role.reason}</p>}
        {d.facts.length > 0 ? (
          <table className="w-full text-left">
            <thead><tr className="text-[13px] text-ink-2"><th className="pb-1 pr-3 font-medium">Fact</th><th className="pb-1 pr-3 font-medium">Value</th><th className="pb-1 pr-3 font-medium">Page</th><th className="pb-1 font-medium">Source line</th></tr></thead>
            <tbody>{d.facts.map((f, i) => (
              <tr key={i} className="border-t border-line align-top">
                <td className="py-1.5 pr-3">{FIELD[f.field] || f.field}</td><td className="tabular py-1.5 pr-3">{String(f.value)}</td><td className="py-1.5 pr-3">{f.page}</td>
                <td className="py-1.5 font-mono text-xs text-ink-2">{f.snippet}</td></tr>))}</tbody>
          </table>
        ) : <p className="text-ink-2">No eligibility facts were extracted from this document.</p>}
        {d.injection_lines.length > 0 && (
          <div className="rounded-lg bg-warn-soft p-3 text-warn">
            <p className="font-medium">Instruction-like text ignored as untrusted content</p>
            <ul className="mt-1 list-disc pl-5 font-mono text-xs">{d.injection_lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>
        )}
        {d.exclusion && <p className="text-bad">Excluded: {d.exclusion}</p>}
        {[...d.notes, d.extraction_note].filter(Boolean).map((n, i) => <p key={i} className="text-ink-2">Note: {n}</p>)}
      </div>
    </details>
  );
}

function Body({ s }) {
  const roleOf = Object.fromEntries(s.considered.map((c) => [c.doc_id, c]));
  const problems = [
    ...s.processing_errors.map((e) => ({ key: `e-${e.file}-${e.code}`, title: e.file, text: e.message, tone: "bad", tag: "Rejected before analysis" })),
    ...s.documents.filter((d) => d.exclusion && !d.exclusion.startsWith("duplicate")).map((d) => ({ key: `x-${d.doc_id}`, title: `${d.doc_id} ${d.name}`, text: d.exclusion, tone: "bad", tag: "Excluded" })),
    ...s.documents.filter((d) => d.exclusion?.startsWith("duplicate")).map((d) => ({ key: `d-${d.doc_id}`, title: `${d.doc_id} ${d.name}`, text: d.exclusion, tone: "warn", tag: "Duplicate" })),
    ...s.documents.flatMap((d) => [...d.notes, d.extraction_note].filter(Boolean).map((n, i) => ({ key: `n-${d.doc_id}-${i}`, title: `${d.doc_id} ${d.name}`, text: n, tone: "warn", tag: "Note" }))),
  ];
  return (
    <>
      <PageHeader title="Analysis" subtitle={`${s.student_name || "Unnamed student"} · ${formatDate(s.created_at)} · processed in ${formatDuration(s.processing_ms)}, evaluated as of ${s.as_of}`}
        actions={<><Link to={`/sessions/${s.session_id}/results`} className={buttonClass("accent")}>View results</Link></>} />

      <Section title="Requirement analysis" hint={`${s.parsed_requirements.length} policy line(s) read. Lines the backend can’t turn into a checkable rule are never guessed. They are reported as unknown.`}>
        <RequirementTable reqs={s.parsed_requirements} />
      </Section>

      <Section title="Document extraction" hint={`${s.documents.length} document(s) processed. Open one to see every fact the backend extracted, with page and source line.`}>
        <div className="space-y-2">{s.documents.map((d) => <DocumentCard key={d.doc_id} d={d} role={roleOf[d.doc_id]} />)}</div>
      </Section>

      <Section title="Evidence matching" hint="Each requirement is checked against the most reliable matching facts. Only evidence from selected records is shown.">
        <ul className="divide-y divide-line rounded-xl border border-line">
          {s.requirements.map((r) => (
            <li key={r.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-ink-3">{r.id}</span><span className="font-medium">{r.text}</span><span className="ml-auto"><VerdictBadge verdict={r.verdict} /></span></div>
              <p className="mt-1 text-sm text-ink-2">{r.reason}</p>
              {r.evidence.length > 0 && <ul className="mt-3 space-y-1.5">{r.evidence.map((e, i) => <EvidenceItem key={i} ev={e} />)}</ul>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Processing errors" hint="Files that were rejected, excluded or only partly read.">
        {problems.length === 0 ? <p className="rounded-xl bg-ok-soft px-4 py-3 text-sm text-ok" data-testid="no-errors">No processing errors. Every uploaded file was read.</p> : (
          <ul className="space-y-2" data-testid="processing-errors">
            {problems.map((p) => (
              <li key={p.key} className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-xl border border-line p-3 text-sm">
                <Badge tone={p.tone}>{p.tag}</Badge><span className="font-medium">{p.title}</span><span className="basis-full text-ink-2 sm:basis-auto">{p.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="border-t border-line pt-6"><Link to={`/sessions/${s.session_id}/results`} className={buttonClass("accent")}>View results</Link></div>
    </>
  );
}

export default function Analysis() {
  return <SessionLoader>{(s) => <Body s={s} />}</SessionLoader>;
}
