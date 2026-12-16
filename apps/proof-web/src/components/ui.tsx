import type { ReactNode } from "react";
import type { Severity, Freshness, FindingStatus } from "../api.js";

export function SeverityPill({ severity }: { severity: Severity }) {
  return <span className={`ofs-pill ofs-pill--${severity}`}>{severity}</span>;
}

const STATUS_CLASS: Record<FindingStatus, string> = { open: "ofs-pill--high", fixed: "ofs-pill--success", accepted: "ofs-pill--medium" };
export function StatusPill({ status }: { status: FindingStatus }) {
  return <span className={`ofs-pill ${STATUS_CLASS[status]}`}>{status}</span>;
}

export function FreshnessBadge({ freshness }: { freshness: Freshness }) {
  const label = freshness === "fresh" ? "Fresh" : freshness === "aging" ? "Aging" : "Stale";
  return <span className={`proof-fresh proof-fresh--${freshness}`}>{label}</span>;
}

export function StatTile({ label, value, meta }: { label: string; value: ReactNode; meta?: ReactNode }) {
  return (
    <div className="proof-tile">
      <div className="proof-tile__label">{label}</div>
      <div className="proof-tile__value">{value}</div>
      {meta ? <div className="proof-tile__meta">{meta}</div> : null}
    </div>
  );
}

const SEVS: Severity[] = ["critical", "high", "medium", "low", "info"];
const SEV_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low", info: "Info" };

export function SeverityBar({ counts }: { counts: Record<Severity, number> }) {
  const total = SEVS.reduce((s, k) => s + (counts[k] ?? 0), 0);
  return (
    <div>
      <div className="proof-sevbar" role="img" aria-label="Severity distribution">
        {total === 0 ? (
          <div className="proof-sevbar__seg" style={{ width: "100%", background: "var(--proof-gauge-track)" }} />
        ) : (
          SEVS.map((k) =>
            counts[k] ? (
              <div key={k} className={`proof-sevbar__seg sev-${k}`} style={{ width: `${(counts[k] / total) * 100}%` }} title={`${SEV_LABEL[k]}: ${counts[k]}`} />
            ) : null,
          )
        )}
      </div>
      <div className="proof-sevlegend">
        {SEVS.map((k) => (
          <span key={k} className="proof-sevlegend__item">
            <span className={`proof-dot sev-${k}`} /> {SEV_LABEL[k]} <strong className="ofs-mono">{counts[k] ?? 0}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

/** SVG donut gauge for the Offensor Score (0–1000). */
export function ScoreGauge({ score, max = 1000 }: { score: number; max?: number }) {
  const pct = Math.max(0, Math.min(1, score / max));
  const r = 74;
  const c = 2 * Math.PI * r;
  const dash = c * pct;
  // Colour by band: strong posture green, weak red.
  const colour = pct >= 0.8 ? "var(--ofs-success)" : pct >= 0.5 ? "var(--ofs-medium)" : "var(--ofs-critical)";
  return (
    <div className="proof-gauge__ring">
      <svg width="168" height="168" viewBox="0 0 168 168" role="img" aria-label={`Offensor Score ${score} of ${max}`}>
        <circle cx="84" cy="84" r={r} fill="none" stroke="var(--proof-gauge-track)" strokeWidth="14" />
        <circle
          cx="84" cy="84" r={r} fill="none" stroke={colour} strokeWidth="14" strokeLinecap="round"
          strokeDasharray={`${dash} ${c - dash}`} transform="rotate(-90 84 84)"
        />
      </svg>
      <div className="proof-gauge__num">
        <div className="proof-gauge__score" style={{ color: colour }}>{score}</div>
        <div className="proof-gauge__outof">/ {max}</div>
      </div>
    </div>
  );
}

export function CopyHash({ value, chars = 20 }: { value: string; chars?: number }) {
  const short = value.length > chars ? `${value.slice(0, chars)}…` : value;
  return (
    <button
      type="button"
      className="proof-code proof-rowbtn"
      title={`Copy: ${value}`}
      onClick={() => { void navigator.clipboard?.writeText(value); }}
    >
      {short}
    </button>
  );
}

export function Skeleton({ height = 18, width = "100%" }: { height?: number; width?: number | string }) {
  return <div className="proof-skeleton" style={{ height, width }} />;
}

export function Spinner() {
  return <span className="proof-spinner" aria-label="loading" role="status" />;
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="ofs-card" style={{ textAlign: "center", padding: "var(--ofs-sp-8)" }}>
      <div className="ofs-h2" style={{ marginBottom: 8 }}>{title}</div>
      {hint ? <p className="ofs-muted" style={{ margin: 0 }}>{hint}</p> : null}
    </div>
  );
}
