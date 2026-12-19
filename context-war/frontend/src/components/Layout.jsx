import { NavLink, Outlet } from "react-router-dom";
import { api } from "../api.js";
import { useAsync } from "../lib/useAsync.js";
import { Spinner } from "./ui.jsx";

const link = ({ isActive }) =>
  `flex items-center gap-3 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm transition-colors lg:px-3 ${isActive ? "bg-white/10 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"}`;

function ApiStatus() {
  const { data, error, loading } = useAsync(api.health, []);
  if (loading) return <p className="flex items-center gap-2 text-xs text-white/50"><Spinner className="size-3" /> Connecting to API</p>;
  if (error) return <p role="status" className="text-xs text-[#ff9b92]">API unreachable</p>;
  return (
    <p role="status" className="text-xs leading-relaxed text-white/50">
      <span className="mr-1.5 inline-block size-1.5 rounded-full bg-[#4ade80] align-middle" />API online · v{data.version}
      <br />{data.ocr_available ? "Image OCR available" : "Image OCR not installed on server"}
    </p>
  );
}

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#2c2d36" />
      <g fill="none" stroke="#a79cff" strokeWidth="2.4" strokeLinecap="round"><path d="M9 11h14M9 16h14M9 21h8" /></g>
      <circle cx="23" cy="21" r="2.6" fill="#6a5af0" />
    </svg>
  );
}

export default function Layout() {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="bg-charcoal text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:justify-between lg:p-5">
        <div className="flex items-center flex-wrap justify-between gap-x-3 gap-y-1 px-4 py-3 lg:block lg:p-0">
          <NavLink to="/" className="flex items-center gap-3">
            <Mark />
            <span className="whitespace-nowrap font-serif text-xl tracking-tight">Context War</span>
          </NavLink>
          <nav aria-label="Main" className="flex gap-1 lg:mt-10 lg:flex-col">
            <NavLink to="/" end className={link}>Dashboard</NavLink>
            <NavLink to="/new" className={link}>New verification</NavLink>
          </nav>
        </div>
        <div className="hidden border-t border-white/10 pt-4 lg:block"><ApiStatus /></div>
      </aside>
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-10">
        <div className="mx-auto max-w-[1040px]"><Outlet /></div>
      </main>
    </div>
  );
}
