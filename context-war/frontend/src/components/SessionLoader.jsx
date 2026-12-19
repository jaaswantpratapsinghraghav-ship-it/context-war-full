import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAsync } from "../lib/useAsync.js";
import { ErrorPanel, Empty, Skeleton, buttonClass } from "./ui.jsx";

/** Loads a stored session from the backend and renders children(session). */
export default function SessionLoader({ children }) {
  const { id } = useParams();
  const { data, error, loading, reload } = useAsync(() => api.session(id), [id]);
  if (loading) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  if (error?.status === 404) return <Empty title="Session not found" action={<Link className={buttonClass("primary")} to="/">Back to dashboard</Link>}>It may have been deleted, or the link is wrong.</Empty>;
  if (error) return <ErrorPanel title="Could not load this session" error={error} onRetry={reload} />;
  return children(data);
}
