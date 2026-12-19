import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAsync } from "../lib/useAsync.js";
import { Button, Empty, ErrorPanel, PageHeader, Skeleton, buttonClass } from "../components/ui.jsx";
import { StatusBadge } from "../components/Evidence.jsx";
import { STATUS, TONE_BAR, formatDate, formatDuration, pct } from "../lib/format.js";

const PAGE = 10;

function Stat({ label, value, note }) {
  return (
    <div className="py-4 pr-4 sm:border-l sm:border-line sm:px-5 sm:first:border-l-0 sm:first:pl-0">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="tabular mt-1 font-serif text-[34px] leading-none tracking-tight">{value}</dd>
      {note && <p className="mt-1.5 text-xs text-ink-3">{note}</p>}
    </div>
  );
}

function StatsStrip({ stats }) {
  const n = stats.total_sessions;
  const parts = Object.keys(STATUS).map((k) => ({ key: k, count: stats.by_status[k] || 0 }));
  return (
    <div>
      <dl className="grid grid-cols-2 gap-y-2 border-y border-line sm:grid-cols-4" aria-label="Statistics">
        <Stat label="Verifications" value={n} note={stats.last_session_at ? `Latest ${formatDate(stats.last_session_at)}` : "None yet"} />
        <Stat label="Eligible rate" value={pct(stats.eligible_rate)} note={n ? `${stats.by_status.ELIGIBLE || 0} of ${n} sessions` : null} />
        <Stat label="Documents processed" value={stats.documents_processed} note={n ? `${stats.avg_records_selected} records used on average` : null} />
        <Stat label="Average processing time" value={formatDuration(stats.avg_processing_ms)} note={stats.requirements_total ? `${stats.requirements_verified} of ${stats.requirements_total} requirements verified` : null} />
      </dl>
      {n > 0 && (
        <div className="mt-5">
          <div className="flex h-2 overflow-hidden rounded-full bg-line" role="img" aria-label="Outcome distribution">
            {parts.map((p) => p.count > 0 && <div key={p.key} className={TONE_BAR[STATUS[p.key].tone]} style={{ width: `${(p.count / n) * 100}%` }} />)}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
            {parts.map((p) => (
              <li key={p.key} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${TONE_BAR[STATUS[p.key].tone]}`} />{STATUS[p.key].label} <span className="tabular font-medium text-ink">{p.count}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SessionRow({ s, onDelete }) {
  const nav = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const open = () => nav(`/sessions/${s.id}/results`);
  async function remove() {
    setBusy(true); setErr(null);
    try { await api.deleteSession(s.id); onDelete(s.id); } catch (e) { setErr(e); setBusy(false); }
  }
  return (
    <tr className="group border-t border-line align-middle hover:bg-paper/70">
      <td className="py-3.5 pr-4">
        <Link to={`/sessions/${s.id}/results`} className="font-medium hover:text-violet">{s.student_name || "Unnamed student"}</Link>
        <p className="font-mono text-xs text-ink-3">{s.id.slice(0, 8)}</p>
      </td>
      <td className="py-3.5 pr-4"><StatusBadge status={s.status} /></td>
      <td className="tabular hidden py-3.5 pr-4 text-sm text-ink-2 md:table-cell">{s.n_verified}/{s.n_requirements} verified</td>
      <td className="tabular hidden py-3.5 pr-4 text-sm text-ink-2 lg:table-cell">{s.n_selected}/5 records · {s.n_documents} uploaded</td>
      <td className="hidden py-3.5 pr-4 text-sm text-ink-2 sm:table-cell">{formatDate(s.created_at)}</td>
      <td className="whitespace-nowrap py-3.5 text-right">
        {confirm ? (
          <span className="inline-flex items-center gap-2 text-sm">
            Delete?
            <Button variant="danger" size="sm" loading={busy} onClick={remove}>Delete</Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
          </span>
        ) : (
          <span className="inline-flex gap-2">
            <Button variant="ghost" size="sm" onClick={open}>Open</Button>
            <Button variant="ghost" size="sm" className="hidden sm:inline-flex" aria-label={`Delete session ${s.id.slice(0, 8)}`} onClick={() => setConfirm(true)}>Delete</Button>
          </span>
        )}
        {err && <p role="alert" className="mt-1 text-xs text-bad">{err.message}</p>}
      </td>
    </tr>
  );
}

export default function Dashboard() {
  const stats = useAsync(api.stats, []);
  const first = useAsync(() => api.sessions({ limit: PAGE, offset: 0 }), []);
  const [extra, setExtra] = useState([]);
  const [removed, setRemoved] = useState(new Set());
  const [more, setMore] = useState({ loading: false, error: null });

  const items = [...(first.data?.items || []), ...extra].filter((s) => !removed.has(s.id));
  const total = (first.data?.total ?? 0) - removed.size;

  async function loadMore() {
    setMore({ loading: true, error: null });
    try {
      const page = await api.sessions({ limit: PAGE, offset: (first.data?.items.length || 0) + extra.length });
      setExtra((e) => [...e, ...page.items]);
      setMore({ loading: false, error: null });
    } catch (error) { setMore({ loading: false, error }); }
  }
  const onDelete = (id) => { setRemoved((r) => new Set(r).add(id)); stats.reload(); };
  const refresh = () => { setExtra([]); setRemoved(new Set()); stats.reload(); first.reload(); };

  return (
    <>
      <PageHeader title="Verification sessions" subtitle="Every figure below is calculated from the sessions stored by the verification backend."
        actions={<Link to="/new" className={buttonClass("accent")}>New verification</Link>} />

      {stats.error ? <ErrorPanel title="Statistics unavailable" error={stats.error} onRetry={stats.reload} />
        : stats.loading ? <div className="grid grid-cols-2 gap-4 border-y border-line py-5 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : <StatsStrip stats={stats.data} />}

      <section className="mt-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-2xl tracking-tight">Recent sessions</h2>
          {!first.loading && !first.error && <Button variant="ghost" size="sm" onClick={refresh}>Refresh</Button>}
        </div>
        {first.error ? <ErrorPanel title="Could not load sessions" error={first.error} onRetry={first.reload} />
          : first.loading ? <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : items.length === 0 ? (
            <Empty title="No verifications yet" action={<Link to="/new" className={buttonClass("accent")}>Start a verification</Link>}>
              Paste an eligibility policy, upload the supporting documents, and the backend will decide which records prove each requirement.
            </Empty>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead><tr className="text-[13px] text-ink-2">
                    <th className="pb-2 pr-4 font-medium">Student</th><th className="pb-2 pr-4 font-medium">Outcome</th>
                    <th className="hidden pb-2 pr-4 font-medium md:table-cell">Requirements</th><th className="hidden pb-2 pr-4 font-medium lg:table-cell">Evidence</th>
                    <th className="hidden pb-2 pr-4 font-medium sm:table-cell">Created</th><th className="pb-2"><span className="sr-only">Actions</span></th>
                  </tr></thead>
                  <tbody>{items.map((s) => <SessionRow key={s.id} s={s} onDelete={onDelete} />)}</tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
                <span className="tabular">Showing {items.length} of {total}</span>
                {items.length < total && <Button variant="ghost" size="sm" loading={more.loading} onClick={loadMore}>Show more</Button>}
              </div>
              {more.error && <div className="mt-3"><ErrorPanel title="Could not load more sessions" error={more.error} onRetry={loadMore} /></div>}
            </>
          )}
      </section>
    </>
  );
}
