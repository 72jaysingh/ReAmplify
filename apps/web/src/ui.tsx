import { useEffect, useState, type ReactNode } from "react";
import { COOKIE_SETTINGS_MARKER } from "./consent";

export type Tone = "verified" | "unknown" | "reject" | "hypothesis" | "info";

export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`chip ${tone}`}>{children}</span>;
}

/** A string that contains the cookie-settings marker is shown with a link to the cookie settings page. */
function withSettingsLink(children: ReactNode): ReactNode {
  if (typeof children !== "string" || !children.includes(COOKIE_SETTINGS_MARKER)) return children;
  const [before, ...rest] = children.split(COOKIE_SETTINGS_MARKER);
  return (
    <>
      {before}
      <a href="#/settings/cookies">Cookie settings</a>
      {rest.join(COOKIE_SETTINGS_MARKER)}
    </>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "error"; children: ReactNode }) {
  return (
    <div className={`notice ${kind === "info" ? "" : kind}`} role={kind === "error" ? "alert" : "status"}>
      {withSettingsLink(children)}
    </div>
  );
}

/** Shown above every AI-assisted result. */
export function AiNotice() {
  return (
    <div className="notice warn ai-notice" role="note">
      <strong>AI-assisted result. It can be wrong or incomplete.</strong> Check the quoted sources yourself and decide for yourself. This is not professional advice and it is not a final decision. <a href="#/legal/ai">How results are produced and their limits</a>.
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Level({ level, max = 4 }: { level: number; max?: number }) {
  return (
    <span className="level" role="img" aria-label={`Level ${level} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < level ? "on" : ""} />
      ))}
    </span>
  );
}

const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Lowest to highest possible points. Solid = backed by evidence. Hatched = could still change. Ticks mark the thresholds. */
export function BoundsBar({ lower, upper, total, qualify, reject }: { lower: number; upper: number; total: number; qualify: number; reject: number }) {
  const p = (v: number) => `${Math.max(0, Math.min(100, (v / total) * 100))}%`;
  return (
    <div>
      <div className="bar" role="img" aria-label={`Between ${n(lower)} and ${n(upper)} of ${n(total)} points. Reject below ${n(reject)}. Qualify at ${n(qualify)}.`}>
        <div className="solid" style={{ width: p(lower) }} />
        <div className="hatch" style={{ left: p(lower), width: `calc(${p(upper)} - ${p(lower)})` }} />
        <div className="tick" style={{ left: p(reject) }} title={`Reject below ${n(reject)}`} />
        <div className="tick" style={{ left: p(qualify) }} title={`Qualify at ${n(qualify)}`} />
      </div>
      <div className="bar-legend">
        <span><span className="swatch s" />Backed by evidence: {n(lower)}</span>
        <span><span className="swatch h" />Still unknown: up to {n(upper - lower)} more</span>
        <span>Reject below {n(reject)} · Qualify at {n(qualify)} · Total {n(total)}</span>
      </div>
    </div>
  );
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; error: string | null; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    fn()
      .then((d) => live && setData(d))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1) };
}

export function shortHash(h: string): string {
  return h.slice(0, 10);
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export const STATUS_LABEL: Record<string, { text: string; tone: Tone }> = {
  verified: { text: "Verified", tone: "verified" },
  partially_verified: { text: "Partly verified", tone: "unknown" },
  unverified: { text: "Unverified", tone: "unknown" },
  confirmed_noncompliant: { text: "Confirmed noncompliant", tone: "reject" },
  not_applicable: { text: "Not applicable", tone: "hypothesis" },
};

export function StatusChip({ status }: { status: string }) {
  const s = STATUS_LABEL[status] ?? { text: status, tone: "info" as Tone };
  return <Chip tone={s.tone}>{s.text}</Chip>;
}
