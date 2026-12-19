import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import type { Severity } from "../api.js";
import { titleCase } from "../format.js";

/* ---- Page header -------------------------------------------------------- */
export function PageHead({ eyebrow, title, sub, actions }: { eyebrow?: string; title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="cx-page-head">
      <div>
        {eyebrow ? <div className="cx-eyebrow">{eyebrow}</div> : null}
        <h1 className="cx-h1">{title}</h1>
        {sub ? <p className="cx-sub">{sub}</p> : null}
      </div>
      {actions ? <div className="cx-row">{actions}</div> : null}
    </div>
  );
}

export function Card({ title, actions, children, pad0 }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; pad0?: boolean }) {
  return (
    <section className={`cx-card${pad0 ? " cx-card--pad0" : ""}`}>
      {title || actions ? (
        <div className="cx-card__head" style={pad0 ? { padding: "var(--ofs-sp-4) var(--ofs-sp-5)", marginBottom: 0, borderBottom: "1px solid var(--ofs-line)" } : undefined}>
          {typeof title === "string" ? <h2 className="cx-card__title">{title}</h2> : title}
          {actions ? <div className="cx-row">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Tile({ label, value, meta }: { label: string; value: ReactNode; meta?: ReactNode }) {
  return (
    <div className="cx-tile">
      <div className="cx-tile__label">{label}</div>
      <div className="cx-tile__value">{value}</div>
      {meta ? <div className="cx-tile__meta">{meta}</div> : null}
    </div>
  );
}

export function Badge({ kind, children }: { kind: string; children?: ReactNode }) {
  return <span className={`cx-badge cx-badge--${kind}`}>{children ?? titleCase(kind)}</span>;
}

const SEVS: Severity[] = ["critical", "high", "medium", "low", "info"];
export function SeverityPill({ severity }: { severity: Severity }) {
  return <span className={`ofs-pill ofs-pill--${severity} cx-sev`}>{severity}</span>;
}

export function SeverityBar({ counts }: { counts: Record<string, number> }) {
  const total = SEVS.reduce((s, k) => s + (counts[k] ?? 0), 0);
  return (
    <div>
      <div className="cx-sevbar" role="img" aria-label="Severity distribution">
        {total === 0
          ? <div className="cx-sevbar__seg" style={{ width: "100%" }} />
          : SEVS.map((k) => (counts[k] ? <div key={k} className={`cx-sevbar__seg sev-${k}`} style={{ width: `${((counts[k] ?? 0) / total) * 100}%` }} title={`${titleCase(k)}: ${counts[k]}`} /> : null))}
      </div>
      <div className="cx-sevlegend">
        {SEVS.map((k) => (
          <span key={k} className="cx-sevlegend__item"><span className={`cx-dot-sev sev-${k}`} /> {titleCase(k)} <strong className="cx-mono">{counts[k] ?? 0}</strong></span>
        ))}
      </div>
    </div>
  );
}

export function ScoreGauge({ score, grade, max = 1000, size = 176 }: { score: number; grade?: string; max?: number; size?: number }) {
  const p = Math.max(0, Math.min(1, score / max));
  const r = size / 2 - 14;
  const c = 2 * Math.PI * r;
  const dash = c * p;
  const colour = p >= 0.85 ? "var(--ofs-success)" : p >= 0.5 ? "var(--ofs-medium)" : "var(--ofs-iron)";
  const cx = size / 2;
  return (
    <div className="cx-gauge" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Offensor Score ${score} of ${max}`}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--ofs-bg)" strokeWidth="14" />
        {/* faint full track + the live arc, with a soft signal glow */}
        <circle
          cx={cx} cy={cx} r={r} fill="none" stroke={colour} strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${dash} ${c - dash}`} transform={`rotate(-90 ${cx} ${cx})`}
          style={{ filter: `drop-shadow(0 0 6px ${colour === "var(--ofs-iron)" ? "rgba(255,61,46,0.45)" : colour === "var(--ofs-success)" ? "rgba(46,125,82,0.4)" : "rgba(200,137,43,0.4)"})`, transition: "stroke-dasharray 640ms cubic-bezier(0.16,1,0.3,1)" }}
        />
      </svg>
      <div className="cx-gauge__num">
        <div className="cx-gauge__score" style={{ color: colour }}>{score}</div>
        <div className="cx-gauge__outof">/ {max}{grade ? <> · <span className="cx-grade" style={{ color: colour }}>{grade}</span></> : null}</div>
      </div>
    </div>
  );
}

/** Data-backed donut. Renders real segments only; empty data says so. */
export function Donut({ segments, total, caption, size = 160 }: { segments: { label: string; value: number; color: string }[]; total?: number; caption?: string; size?: number }) {
  const sum = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const centre = total ?? sum;
  const r = size / 2 - 12;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  if (sum <= 0) {
    return (
      <div className="cx-donut" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="No data">
          <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--ofs-bg)" strokeWidth="12" />
        </svg>
        <div className="cx-donut__center"><div className="cx-donut__num">0</div>{caption ? <div className="cx-donut__cap">{caption}</div> : null}</div>
      </div>
    );
  }
  let offset = 0;
  return (
    <div className="cx-donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={caption ?? "Distribution"}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--ofs-bg)" strokeWidth="12" />
        {segments.filter((s) => s.value > 0).map((s, i) => {
          const frac = s.value / sum;
          const len = c * frac;
          const el = (
            <circle key={i} cx={cx} cy={cx} r={r} fill="none" stroke={s.color} strokeWidth="12"
              strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cx})`}>
              <title>{`${s.label}: ${s.value}`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
      </svg>
      <div className="cx-donut__center">
        <div className="cx-donut__num">{centre}</div>
        {caption ? <div className="cx-donut__cap">{caption}</div> : null}
      </div>
    </div>
  );
}

/** Data-backed mini bar chart (chronological counts). */
export function TrendBars({ values, label }: { values: number[]; label?: string }) {
  if (values.length === 0) return <div className="cx-hint">No history to chart yet.</div>;
  const max = Math.max(1, ...values);
  const peak = values.indexOf(max);
  return (
    <div className="cx-bars" role="img" aria-label={label ?? "Trend"}>
      {values.map((v, i) => (
        <div key={i} className={`cx-bars__bar${i === peak ? " is-peak" : ""}`} style={{ height: `${Math.max(6, (v / max) * 100)}%` }} title={`${v}`} />
      ))}
    </div>
  );
}

/** Directional delta chip. Direction is derived from the real change. */
export function DeltaChip({ value, suffix = "", invert = false }: { value: number; suffix?: string; invert?: boolean }) {
  const dir = value > 0 ? "up" : value < 0 ? "down" : "flat";
  // invert=true means "up is bad" (e.g. more open findings) — colour accordingly.
  const kind = dir === "flat" ? "flat" : invert ? (dir === "up" ? "down" : "up") : dir;
  const arrow = dir === "up" ? "▲" : dir === "down" ? "▼" : "–";
  return <span className={`cx-delta cx-delta--${kind}`}>{arrow} {value > 0 ? "+" : ""}{value}{suffix}</span>;
}

/** Minimal sparkline from a numeric series (chronological). Data-backed only. */
export function Sparkline({ values, width = 240, height = 48, max = 1000 }: { values: number[]; width?: number; height?: number; max?: number }) {
  if (values.length < 2) return <div className="cx-hint">Not enough history to chart yet.</div>;
  const stepX = width / (values.length - 1);
  const pts = values.map((v, i) => `${(i * stepX).toFixed(1)},${(height - (Math.max(0, Math.min(max, v)) / max) * height).toFixed(1)}`);
  const last = values[values.length - 1]!;
  const first = values[0]!;
  const colour = last >= first ? "var(--ofs-success)" : "var(--ofs-iron)";
  return (
    <svg className="cx-spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Score history">
      <polyline points={pts.join(" ")} fill="none" stroke={colour} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="cx-empty">
      <div className="cx-empty__title">{title}</div>
      {hint ? <p style={{ margin: "0 auto 14px", maxWidth: "46ch" }}>{hint}</p> : null}
      {action}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return <div className="cx-row" style={{ color: "var(--ofs-text-muted)", padding: "var(--ofs-sp-5)" }}><span className="cx-spinner" /> {label}…</div>;
}

export function ErrorNote({ message }: { message: string }) {
  return <div className="cx-error" role="alert">{message}</div>;
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return <div className="cx-stack" style={{ padding: "var(--ofs-sp-4)" }}>{Array.from({ length: rows }).map((_, i) => <div key={i} className="cx-skel" style={{ height: 16 }} />)}</div>;
}

export function CopyHash({ value, chars = 18 }: { value: string; chars?: number }) {
  const short = value.length > chars ? `${value.slice(0, chars)}…` : value;
  return <button type="button" className="cx-codebtn" title={`Copy: ${value}`} onClick={() => void navigator.clipboard?.writeText(value)}>{short}</button>;
}

/* ---- Toasts ------------------------------------------------------------- */
interface Toast { id: number; kind: "ok" | "error"; text: string }
interface ToastCtx { push: (kind: "ok" | "error", text: string) => void }
const ToastContext = createContext<ToastCtx | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: "ok" | "error", text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="cx-toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`cx-toast cx-toast--${t.kind}`}>{t.text}</div>)}
      </div>
    </ToastContext.Provider>
  );
}
export function useToast(): ToastCtx {
  return useContext(ToastContext) ?? { push: () => {} };
}

/* ---- Drawer ------------------------------------------------------------- */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="cx-scrim" onClick={onClose} role="presentation">
      <div className="cx-drawer" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="cx-drawer__head">
          <h2 className="cx-card__title">{title}</h2>
          <button type="button" className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="ofs-field">
      <span className="ofs-label">{label}</span>
      {children}
      {hint ? <span className="cx-hint">{hint}</span> : null}
    </label>
  );
}
