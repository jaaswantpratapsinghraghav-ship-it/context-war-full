import { useEffect, useState } from "react";
import { DOC_TYPE, FIELD, formatBytes } from "../lib/format.js";
import { Badge, Spinner } from "./ui.jsx";

const readText = (file) => (typeof file.text === "function" ? file.text() : new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(file);
}));
const ext = (n) => (n.includes(".") ? n.split(".").pop().toLowerCase() : "");

function Visual({ file }) {
  const e = ext(file.name);
  const [url, setUrl] = useState(null);
  const [text, setText] = useState(null);
  useEffect(() => {
    let u = null, alive = true;
    setText(null); setUrl(null);
    if (["png", "jpg", "jpeg", "pdf"].includes(e)) { u = URL.createObjectURL(file); setUrl(u); }
    else readText(file).then((t) => alive && setText(t.slice(0, 6000))).catch(() => alive && setText("(This file could not be read for preview.)"));
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [file, e]);

  if (["png", "jpg", "jpeg"].includes(e)) return url && <img src={url} alt={`Preview of ${file.name}`} className="max-h-[420px] w-full rounded-lg border border-line object-contain bg-paper" />;
  if (e === "pdf") return url && <iframe title={`Preview of ${file.name}`} src={url} className="h-[420px] w-full rounded-lg border border-line bg-paper" />;
  return text == null ? <div className="skeleton h-40" /> : <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-paper p-3 font-mono text-xs leading-relaxed">{text}</pre>;
}

/** Result of the backend's extraction of a single file (POST /api/extract). */
export function ExtractionSummary({ state }) {
  if (!state) return null;
  if (state.loading) return <p className="flex items-center gap-2 text-sm text-ink-2"><Spinner /> Extracting on the server…</p>;
  if (state.error) return <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error.message}{Array.isArray(state.error.details) ? " " + state.error.details.map((d) => d.message).join("; ") : ""}</p>;
  const d = state.data.documents[0];
  const rejected = state.data.processing_errors[0];
  if (!d) return <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{rejected ? rejected.message : "No document was extracted."}</p>;
  return (
    <div className="reveal space-y-3 rounded-lg border border-line p-3" data-testid="extraction-summary">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={d.readable ? "violet" : "bad"}>{DOC_TYPE[d.doc_type] || d.doc_type}</Badge>
        <span className="text-ink-2">{d.pages} page{d.pages === 1 ? "" : "s"} · reliability {d.reliability.toFixed(2)}</span>
        {d.student_name && <span className="text-ink-2">· {d.student_name}</span>}
      </div>
      {d.exclusion && <p className="text-sm text-bad">{d.exclusion}</p>}
      {d.facts.length > 0 ? (
        <ul className="space-y-1.5">
          {d.facts.map((f, i) => (
            <li key={i} className="text-sm"><span className="font-medium">{FIELD[f.field] || f.field}:</span> {String(f.value)}
              <span className="text-ink-3"> · page {f.page}</span>
              <p className="truncate font-mono text-xs text-ink-2">“{f.snippet}”</p></li>
          ))}
        </ul>
      ) : !d.exclusion && <p className="text-sm text-ink-2">No eligibility facts were recognised in this document.</p>}
      {d.injection_lines.length > 0 && <p className="text-sm text-warn">{d.injection_lines.length} instruction-like line(s) will be ignored as untrusted content.</p>}
      {[...d.notes, d.extraction_note].filter(Boolean).map((n, i) => <p key={i} className="text-sm text-ink-2">{n}</p>)}
    </div>
  );
}

export default function FilePreview({ file, extraction }) {
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="truncate font-medium" title={file.name}>{file.name}</h3>
        <span className="tabular shrink-0 text-xs text-ink-3">{formatBytes(file.size)}</span>
      </div>
      <Visual file={file} />
      <ExtractionSummary state={extraction} />
    </div>
  );
}
