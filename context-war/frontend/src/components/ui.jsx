import { TONE } from "../lib/format.js";

export function Badge({ tone = "neutral", children, className = "" }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE[tone]} ${className}`}>{children}</span>;
}

export function Spinner({ className = "size-4" }) {
  return (
    <svg className={`spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

const BTN = {
  primary: "bg-ink text-white hover:bg-charcoal-2 disabled:bg-ink-3",
  accent: "bg-violet text-white hover:bg-[#5a4be0] disabled:bg-[#b6afff]",
  ghost: "bg-white text-ink border border-line hover:bg-paper disabled:text-ink-3",
  danger: "bg-white text-bad border border-line hover:bg-bad-soft disabled:text-ink-3",
};
export function buttonClass(variant = "primary", size = "md") {
  const sz = size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm";
  return `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed ${sz} ${BTN[variant]}`;
}
export function Button({ variant, size, loading, children, className = "", ...rest }) {
  return (
    <button className={`${buttonClass(variant, size)} ${className}`} disabled={rest.disabled || loading} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="min-w-0">
        <h1 className="font-serif text-[34px] leading-tight tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[62ch] text-[15px] text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, hint, children, aside, id }) {
  return (
    <section id={id} className="border-t border-line py-8">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-serif text-2xl tracking-tight">{title}</h2>
          {hint && <p className="mt-0.5 max-w-[70ch] text-sm text-ink-2">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function ErrorPanel({ title = "Something went wrong", error, onRetry }) {
  const details = Array.isArray(error?.details) ? error.details : [];
  return (
    <div role="alert" className="rounded-xl border border-bad/25 bg-bad-soft p-4 text-sm">
      <p className="font-medium text-bad">{title}</p>
      <p className="mt-1 text-ink">{error?.message || String(error)}</p>
      {details.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-ink-2">
          {details.map((d, i) => <li key={i}>{d.file || d.field ? <b className="font-medium text-ink">{d.file || d.field}: </b> : null}{d.message}</li>)}
        </ul>
      )}
      {error?.code && error.code !== "unknown" && <p className="mt-2 font-mono text-xs text-ink-3">{error.code}{error.status ? ` · HTTP ${error.status}` : ""}</p>}
      {onRetry && <Button variant="ghost" size="sm" className="mt-3" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-12 text-center">
      <p className="font-serif text-xl">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-[46ch] text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Skeleton({ className = "h-4 w-full" }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function Meter({ value, tone = "violet" }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-line" role="img" aria-label={`${Math.round(value * 100)} percent`}>
      <div className="h-full rounded-full bg-violet" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}
