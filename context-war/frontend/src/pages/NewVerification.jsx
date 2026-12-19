import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAsync } from "../lib/useAsync.js";
import { Button, ErrorPanel, PageHeader, Skeleton } from "../components/ui.jsx";
import FilePreview from "../components/FilePreview.jsx";
import { describeRule, formatBytes } from "../lib/format.js";

const keyOf = (f) => `${f.name}:${f.size}:${f.lastModified}`;
const extOf = (n) => (n.includes(".") ? "." + n.split(".").pop().toLowerCase() : "");
const inputCls = "w-full rounded-lg border border-line bg-white px-3 py-2 text-[15px] placeholder:text-ink-3 focus:border-violet focus:outline-none focus:ring-2 focus:ring-violet/20";

function PolicyCheck({ state }) {
  if (!state) return null;
  if (state.loading) return <p className="text-sm text-ink-2">Parsing policy on the server…</p>;
  if (state.error) return <ErrorPanel title="Policy could not be checked" error={state.error} />;
  const reqs = state.data.parsed_requirements || [];
  return (
    <ol className="reveal mt-3 divide-y divide-line rounded-lg border border-line text-sm" data-testid="policy-check">
      {reqs.map((r) => (
        <li key={r.id} className="flex items-start gap-3 px-3 py-2">
          <span className="font-mono text-xs text-ink-3">{r.id}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate">{r.text}</span>
            {r.ambiguous ? <span className="text-warn">Can’t be verified automatically. It will be reported as unknown.</span>
              : <span className="text-ok">Understood as: {describeRule(r)}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function NewVerification() {
  const nav = useNavigate();
  const cfg = useAsync(api.config, []);
  const input = useRef(null);
  const [policy, setPolicy] = useState("");
  const [student, setStudent] = useState("");
  const [asOf, setAsOf] = useState("");
  const [files, setFiles] = useState([]);
  const [fileMsgs, setFileMsgs] = useState([]);
  const [active, setActive] = useState(null);
  const [extractions, setExtractions] = useState({});
  const [policyCheck, setPolicyCheck] = useState(null);
  const [drag, setDrag] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  const c = cfg.data;
  const total = useMemo(() => files.reduce((n, f) => n + f.size, 0), [files]);
  const activeFile = files.find((f) => keyOf(f) === active) || files[0];
  const ready = policy.trim() && files.length > 0 && c && policy.length <= c.max_policy_chars && !submitting;

  function addFiles(list) {
    if (!c) return;
    const msgs = [];
    let next = [...files], sum = total;
    for (const f of Array.from(list)) {
      if (next.some((x) => keyOf(x) === keyOf(f))) { msgs.push(`${f.name} is already added.`); continue; }
      if (!c.allowed_extensions.includes(extOf(f.name))) { msgs.push(`${f.name}: ${extOf(f.name) || "this"} files aren’t supported. Use ${c.allowed_extensions.join(", ")}.`); continue; }
      if (f.size === 0) { msgs.push(`${f.name} is empty.`); continue; }
      if (f.size > c.max_file_bytes) { msgs.push(`${f.name} is ${formatBytes(f.size)}; the limit is ${formatBytes(c.max_file_bytes)} per file.`); continue; }
      if (next.length >= c.max_files) { msgs.push(`${f.name} wasn’t added: at most ${c.max_files} files per verification.`); continue; }
      if (sum + f.size > c.max_total_bytes) { msgs.push(`${f.name} wasn’t added: total upload would exceed ${formatBytes(c.max_total_bytes)}.`); continue; }
      next.push(f); sum += f.size;
    }
    setFiles(next); setFileMsgs(msgs);
    if (!active && next.length) setActive(keyOf(next[0]));
  }
  function removeFile(f) {
    const rest = files.filter((x) => keyOf(x) !== keyOf(f));
    setFiles(rest); setFileMsgs([]);
    setExtractions(({ [keyOf(f)]: _, ...o }) => o);
    if (active === keyOf(f)) setActive(rest[0] ? keyOf(rest[0]) : null);
  }

  async function checkExtraction() {
    setExtractions(Object.fromEntries(files.map((f) => [keyOf(f), { loading: true }])));
    await Promise.all(files.map(async (f) => {
      try { const data = await api.extract({ files: [f] }); setExtractions((e) => ({ ...e, [keyOf(f)]: { data } })); }
      catch (error) { setExtractions((e) => ({ ...e, [keyOf(f)]: { error } })); }
    }));
  }
  async function checkPolicy() {
    setPolicyCheck({ loading: true });
    try { setPolicyCheck({ data: await api.extract({ policy }) }); } catch (error) { setPolicyCheck({ error }); }
  }
  async function submit(e) {
    e.preventDefault();
    if (!ready) return;
    setSubmitting(true); setSubmitError(null);
    try {
      const s = await api.verify({ policy, files, studentName: student.trim(), asOf });
      nav(`/sessions/${s.session_id}/analysis`);
    } catch (error) { setSubmitError(error); setSubmitting(false); }
  }

  if (cfg.error) return <><PageHeader title="New verification" /><ErrorPanel title="Can’t reach the verification server" error={cfg.error} onRetry={cfg.reload} /></>;

  return (
    <>
      <PageHeader title="New verification" subtitle="Add the eligibility policy and the student’s documents. The backend extracts the facts, checks every requirement and selects the smallest set of records that proves the outcome." />
      <form onSubmit={submit} className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]" noValidate>
        <div className="space-y-8">
          <div>
            <label htmlFor="policy" className="mb-1.5 block text-sm font-medium">Eligibility policy</label>
            <textarea id="policy" rows={9} value={policy} onChange={(e) => { setPolicy(e.target.value); setPolicyCheck(null); }}
              placeholder={"One requirement per line, for example:\nMinimum 75% aggregate marks\nAnnual family income must not exceed Rs. 8,00,000\nMust be enrolled in B.Tech program"}
              className={`${inputCls} resize-y font-mono text-[13px] leading-relaxed`} />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
              <span className="tabular">{policy.length.toLocaleString()}{c ? ` / ${c.max_policy_chars.toLocaleString()}` : ""} characters</span>
              <Button type="button" variant="ghost" size="sm" disabled={!policy.trim() || policyCheck?.loading} onClick={checkPolicy}>Check how the policy is read</Button>
            </div>
            {c && policy.length > c.max_policy_chars && <p role="alert" className="mt-1 text-sm text-bad">Policy is longer than {c.max_policy_chars.toLocaleString()} characters.</p>}
            <PolicyCheck state={policyCheck} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="student" className="mb-1.5 block text-sm font-medium">Student name <span className="font-normal text-ink-3">(optional)</span></label>
              <input id="student" value={student} onChange={(e) => setStudent(e.target.value)} maxLength={120} autoComplete="off" className={inputCls} />
              <p className="mt-1 text-xs text-ink-3">When given, documents naming a different student are excluded.</p>
            </div>
            <div>
              <label htmlFor="asof" className="mb-1.5 block text-sm font-medium">Evaluate as of <span className="font-normal text-ink-3">(optional)</span></label>
              <input id="asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} className={inputCls} />
              <p className="mt-1 text-xs text-ink-3">Used for age checks. Defaults to today.</p>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span id="docs-label" className="text-sm font-medium">Documents</span>
              {c && <span className="tabular text-xs text-ink-3">{files.length}/{c.max_files} files · {formatBytes(total)}</span>}
            </div>
            {cfg.loading ? <Skeleton className="h-32" /> : (
              <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
                className={`rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${drag ? "border-violet bg-violet-soft" : "border-ink-3/50 bg-paper/60"}`}>
                <p className="text-sm">Drop PDFs, images or text files here, or</p>
                <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => input.current.click()}>Choose files</Button>
                <input ref={input} type="file" multiple hidden aria-labelledby="docs-label" data-testid="file-input" accept={c.allowed_extensions.join(",")}
                  onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
                <p className="mt-3 text-xs text-ink-3">{c.allowed_extensions.join("  ")} · up to {formatBytes(c.max_file_bytes)} each{c.ocr_available ? "" : " · scanned images can’t be read: OCR isn’t installed on this server"}</p>
              </div>
            )}
            {fileMsgs.length > 0 && <ul role="alert" className="mt-2 space-y-0.5 text-sm text-bad">{fileMsgs.map((m, i) => <li key={i}>{m}</li>)}</ul>}
            {files.length > 0 && (
              <>
                <ul className="mt-3 divide-y divide-line rounded-lg border border-line" aria-label="Selected files">
                  {files.map((f) => (
                    <li key={keyOf(f)} className={`flex items-center gap-2 px-3 py-2 text-sm ${keyOf(f) === keyOf(activeFile) ? "bg-violet-soft/60" : ""}`}>
                      <button type="button" onClick={() => setActive(keyOf(f))} className="min-w-0 flex-1 truncate text-left" aria-label={`Preview ${f.name}`}>{f.name}</button>
                      <span className="tabular text-xs text-ink-3">{formatBytes(f.size)}</span>
                      <button type="button" onClick={() => removeFile(f)} aria-label={`Remove ${f.name}`} className="rounded px-1.5 text-ink-3 hover:bg-paper hover:text-bad">Remove</button>
                    </li>
                  ))}
                </ul>
                <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={checkExtraction}>Check what the server extracts</Button>
              </>
            )}
          </div>

          {submitError && <ErrorPanel title="Verification didn’t run" error={submitError} />}
          <div className="flex items-center gap-4">
            <Button type="submit" variant="accent" disabled={!ready} loading={submitting}>{submitting ? "Verifying…" : "Start verification"}</Button>
            {!ready && !submitting && <p className="text-sm text-ink-3">{!policy.trim() ? "Add a policy to continue." : files.length === 0 ? "Add at least one document." : ""}</p>}
            {submitting && <p className="text-sm text-ink-2">Uploading, extracting and verifying. Scanned files can take longer.</p>}
          </div>
        </div>

        <aside className="lg:sticky lg:top-8 lg:self-start" aria-label="Document preview">
          <h2 className="mb-3 font-serif text-xl">Preview</h2>
          {activeFile ? <FilePreview file={activeFile} extraction={extractions[keyOf(activeFile)]} />
            : <p className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-sm text-ink-3">Select a file to preview it here.</p>}
        </aside>
      </form>
    </>
  );
}
