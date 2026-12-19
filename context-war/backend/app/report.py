"""Report rendering from a stored session dict. The report contains only what the engine decided;
nothing is recomputed here. All document-derived strings are untrusted and are escaped."""
from __future__ import annotations
import io, json
from html import escape as e

FORMATS = {"json": "application/json", "md": "text/markdown; charset=utf-8",
           "html": "text/html; charset=utf-8", "pdf": "application/pdf"}
STATUS_COLOR = {"ELIGIBLE": "#0f7b4f", "NOT ELIGIBLE": "#b42318", "INSUFFICIENT EVIDENCE": "#b54708", "CONFLICTING EVIDENCE": "#6941c6"}
VERDICT_COLOR = {"verified": "#0f7b4f", "failed": "#b42318", "unknown": "#b54708", "conflicting": "#6941c6"}
DISCLAIMER = ("Document authenticity is not verified; only content and cross-record consistency are checked. "
              "This report is produced by a deterministic rules engine and supports, but does not replace, human review.")


def _refs(ev: list[dict]) -> str:
    return ", ".join(f"{x['doc_id']} p.{x['page']}" for x in ev) or "-"


def to_markdown(s: dict) -> str:
    def cell(v) -> str:
        return str(v).replace("|", "\\|").replace("\n", " ")
    L = [f"# Eligibility verification report", "",
         f"- **Session:** {s['session_id']}", f"- **Created:** {s['created_at']}",
         f"- **Student:** {cell(s['student_name'] or 'not provided')}", f"- **Evaluated as of:** {s['as_of']}", "",
         f"## Decision: {s['status']}", "", s["summary"], "", f"Evidence strength: **{s['evidence_strength']}**", "",
         "## Requirements", "", "| ID | Requirement | Verdict | Evidence | Reason |", "|---|---|---|---|---|"]
    L += [f"| {r['id']} | {cell(r['text'])} | {r['verdict']} | {cell(_refs(r['evidence']))} | {cell(r['reason'])} |" for r in s["requirements"]]
    L += ["", f"## Selected evidence ({len(s['selected'])} of max 5)", ""]
    L += [f"- **{x['doc_id']} {cell(x['name'])}** ({x['doc_type']}, reliability {x['reliability']}): {cell(x['why'])}" for x in s["selected"]] or ["- none"]
    L += ["", "## Evidence references", ""]
    L += [f"- {r['id']}: {x['doc_id']} ({cell(x['doc_name'])}) page {x['page']}: `{cell(x['snippet'])}`"
          for r in s["requirements"] for x in r["evidence"]] or ["- none"]
    L += ["", "## Missing evidence", ""]
    L += [f"- {m['requirement_id']}: needs {cell(m['needed'])}. {cell(m['reason'])}" for m in s["missing"]] or ["- none"]
    L += ["", "## Contradictions", ""]
    L += [f"- {c['requirement_id']} ({c['field']}): " + "; ".join(f"{x['doc_id']}={x['value']}" for x in c["records"]) for c in s["contradictions"]] or ["- none"]
    L += ["", "## Documents considered", ""]
    L += [f"- {d['doc_id']} {cell(d['name'])}: **{d['role']}**. {cell(d['reason'])}" for d in s["considered"]] or ["- none"]
    L += ["", "## Limitations", ""] + [f"- {cell(x)}" for x in s["limitations"]]
    if s["processing_errors"]:
        L += ["", "## Files rejected before analysis", ""] + [f"- {cell(x['file'])}: {cell(x['message'])}" for x in s["processing_errors"]]
    return "\n".join(L + ["", f"_{DISCLAIMER}_", ""])


def to_html(s: dict) -> str:
    def badge(text, color): return f'<b style="color:{color}">{e(str(text))}</b>'
    def rows(items): return "".join(items) or '<tr><td colspan="5">None</td></tr>'
    req_rows = [f"<tr><td>{e(r['id'])}</td><td>{e(r['text'])}</td><td>{badge(r['verdict'].upper(), VERDICT_COLOR[r['verdict']])}</td>"
                f"<td>{e(_refs(r['evidence']))}</td><td>{e(r['reason'])}</td></tr>" for r in s["requirements"]]
    sel = [f"<tr><td>{e(x['doc_id'])}</td><td>{e(x['name'])}</td><td>{e(x['doc_type'])}</td><td>{x['reliability']}</td><td>{e(x['why'])}</td></tr>" for x in s["selected"]]
    ev = [f"<tr><td>{e(r['id'])}</td><td>{e(x['doc_id'])} {e(x['doc_name'])}</td><td>{x['page']}</td><td>{e(x['snippet'])}</td><td>{'meets rule' if x['satisfies'] else 'does not meet rule'}</td></tr>"
          for r in s["requirements"] for x in r["evidence"]]
    miss = "".join(f"<li><b>{e(m['requirement_id'])}</b>: needs {e(m['needed'])}. {e(m['reason'])}</li>" for m in s["missing"]) or "<li>None</li>"
    contra = "".join(f"<li><b>{e(c['requirement_id'])}</b> ({e(str(c['field']))}): " + "; ".join(f"{e(x['doc_id'])} = {e(str(x['value']))}" for x in c["records"]) + "</li>"
                     for c in s["contradictions"]) or "<li>None</li>"
    cons = [f"<tr><td>{e(d['doc_id'])}</td><td>{e(d['name'])}</td><td>{e(d['role'])}</td><td>{e(d['reason'])}</td></tr>" for d in s["considered"]]
    lim = "".join(f"<li>{e(x)}</li>" for x in s["limitations"])
    perr = "".join(f"<li>{e(x['file'])}: {e(x['message'])}</li>" for x in s["processing_errors"])
    color = STATUS_COLOR.get(s["status"], "#333")
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Eligibility report {e(s['session_id'][:8])}</title>
<style>body{{font-family:Helvetica,Arial,sans-serif;color:#1f2024;font-size:10pt;line-height:1.4}}
h1{{font-size:20pt;margin:0 0 4pt}}h2{{font-size:13pt;margin:16pt 0 4pt;color:#3b3a52}}table{{width:100%;border-collapse:collapse}}
th{{text-align:left;background-color:#f0eff7;padding:4pt;font-size:9pt}}td{{padding:4pt;border-bottom:1px solid #ddd;vertical-align:top;font-size:9pt}}
.meta{{color:#666;font-size:9pt}}.status{{font-size:16pt;font-weight:bold;color:{color}}}.fine{{color:#666;font-size:8pt;margin-top:18pt}}</style></head><body>
<h1>Eligibility verification report</h1>
<p class="meta">Session {e(s['session_id'])} &middot; {e(s['created_at'])} &middot; Student: {e(s['student_name'] or 'not provided')} &middot; Evaluated as of {e(s['as_of'])}</p>
<p class="status">{e(s['status'])}</p><p>{e(s['summary'])}</p><p>Evidence strength: <b>{e(s['evidence_strength'])}</b></p>
<h2>Requirements</h2><table><tr><th>ID</th><th>Requirement</th><th>Verdict</th><th>Evidence</th><th>Reason</th></tr>{rows(req_rows)}</table>
<h2>Selected evidence ({len(s['selected'])} of max 5)</h2><table><tr><th>ID</th><th>Document</th><th>Type</th><th>Reliability</th><th>Why selected</th></tr>{rows(sel)}</table>
<h2>Evidence references</h2><table><tr><th>Req</th><th>Document</th><th>Page</th><th>Extracted line</th><th>Result</th></tr>{rows(ev)}</table>
<h2>Missing evidence</h2><ul>{miss}</ul><h2>Contradictions</h2><ul>{contra}</ul>
<h2>Documents considered</h2><table><tr><th>ID</th><th>Name</th><th>Role</th><th>Reason</th></tr>{rows(cons)}</table>
<h2>Limitations</h2><ul>{lim}</ul>{f'<h2>Files rejected before analysis</h2><ul>{perr}</ul>' if perr else ''}
<p class="fine">{e(DISCLAIMER)}</p></body></html>"""


def to_pdf(s: dict) -> bytes:
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz
    buf = io.BytesIO()
    story = fitz.Story(html=to_html(s))
    writer = fitz.DocumentWriter(buf)
    media = fitz.paper_rect("a4")
    where = media + (36, 36, -36, -36)
    more = True
    while more:
        dev = writer.begin_page(media)
        more, _ = story.place(where)
        story.draw(dev)
        writer.end_page()
    writer.close()
    return buf.getvalue()


def render(s: dict, fmt: str) -> bytes:
    if fmt == "json":
        return json.dumps(s, indent=2).encode()
    if fmt == "md":
        return to_markdown(s).encode()
    if fmt == "html":
        return to_html(s).encode()
    if fmt == "pdf":
        return to_pdf(s)
    raise ValueError(fmt)
