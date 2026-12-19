/**
 * OFFENSOR visualisation toolkit.
 *
 * Dependency-free, data-backed SVG visualisations for the Intelligence
 * Environment. Every component renders ONLY the data it is given — no series is
 * invented, and empty/insufficient inputs render an honest empty state rather
 * than a fabricated shape. Colours come from the design-system tokens (brand
 * severity ramp + the restrained --ofs-viz-* multi-series palette).
 */
import { useId, type ReactNode } from "react";

export const VIZ = {
  iron: "var(--ofs-viz-iron, #FF4B3A)",
  azure: "var(--ofs-viz-azure, #4EA8FF)",
  violet: "var(--ofs-viz-violet, #9B7BFF)",
  teal: "var(--ofs-viz-teal, #37E0C8)",
  amber: "var(--ofs-viz-amber, #F2B33C)",
  green: "var(--ofs-viz-green, #57D08A)",
} as const;

export const SEV_COLOR: Record<string, string> = {
  critical: "var(--ofs-critical)",
  high: "var(--ofs-high)",
  medium: "var(--ofs-medium)",
  low: "var(--ofs-low)",
  info: "var(--ofs-info)",
};

/* ---- Radial score (hero gauge with gradient + glow) --------------------- */
export function RadialScore({
  value, max = 1000, grade, caption, size = 220, thickness = 16,
}: { value: number | null; max?: number; grade?: string; caption?: string; size?: number; thickness?: number }) {
  const gid = useId().replace(/:/g, "");
  const r = size / 2 - thickness / 2 - 6;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  const p = value === null ? 0 : Math.max(0, Math.min(1, value / max));
  const colour = value === null ? "var(--ofs-info)" : p >= 0.85 ? "var(--ofs-success)" : p >= 0.5 ? "var(--ofs-medium)" : "var(--ofs-critical)";
  const glow = value === null ? "rgba(154,163,178,0.3)" : p >= 0.85 ? "rgba(63,211,154,0.5)" : p >= 0.5 ? "rgba(242,179,60,0.5)" : "rgba(255,75,58,0.55)";
  return (
    <div className="cx-radial" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={value === null ? "No score yet" : `Score ${value} of ${max}`}>
        <defs>
          <linearGradient id={`g${gid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colour} stopOpacity="0.95" />
            <stop offset="100%" stopColor={colour} stopOpacity="0.55" />
          </linearGradient>
          <filter id={`f${gid}`} x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor={glow} />
          </filter>
        </defs>
        {/* ticks */}
        {Array.from({ length: 60 }).map((_, i) => {
          const a = (i / 60) * 2 * Math.PI - Math.PI / 2;
          const inner = r + thickness / 2 + 3;
          const outer = inner + (i % 5 === 0 ? 6 : 3);
          return <line key={i} x1={cx + Math.cos(a) * inner} y1={cx + Math.sin(a) * inner} x2={cx + Math.cos(a) * outer} y2={cx + Math.sin(a) * outer} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />;
        })}
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={thickness} />
        {value !== null && (
          <circle
            cx={cx} cy={cx} r={r} fill="none" stroke={`url(#g${gid})`} strokeWidth={thickness} strokeLinecap="round"
            strokeDasharray={`${c * p} ${c - c * p}`} transform={`rotate(-90 ${cx} ${cx})`} filter={`url(#f${gid})`}
            style={{ transition: "stroke-dasharray 900ms cubic-bezier(0.16,1,0.3,1)" }}
          />
        )}
      </svg>
      <div className="cx-radial__c">
        {value === null ? (
          <>
            <div className="cx-radial__v" style={{ fontSize: 22, color: "var(--ofs-text-muted)" }}>—</div>
            <div className="cx-radial__cap">No baseline yet</div>
          </>
        ) : (
          <>
            <div className="cx-radial__v" style={{ color: colour }}>{value}</div>
            <div className="cx-radial__cap">/ {max}{grade ? <> · <span className="cx-radial__grade" style={{ color: colour }}>{grade}</span></> : null}</div>
            {caption ? <div className="cx-radial__cap" style={{ marginTop: 2 }}>{caption}</div> : null}
          </>
        )}
      </div>
    </div>
  );
}

/* ---- Area trend (gradient area + line + optional markers) ---------------- */
export function AreaTrend({
  values, width = 520, height = 150, color = "var(--ofs-iron)", max, min = 0, label, showDots = true,
}: { values: number[]; width?: number; height?: number; color?: string; max?: number; min?: number; label?: string; showDots?: boolean }) {
  const gid = useId().replace(/:/g, "");
  if (values.length < 2) return <div className="cx-hint" style={{ padding: "24px 0" }}>Not enough history to chart yet.</div>;
  const hi = max ?? Math.max(...values);
  const lo = Math.min(min, ...values);
  const span = hi - lo || 1;
  const pad = 8;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const x = (i: number) => pad + (i / (values.length - 1)) * w;
  const y = (v: number) => pad + h - ((v - lo) / span) * h;
  const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const area = `M${x(0)},${y(values[0]!)} ` + values.map((v, i) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ") + ` L${x(values.length - 1)},${pad + h} L${x(0)},${pad + h} Z`;
  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label ?? "Trend"} preserveAspectRatio="none" style={{ display: "block" }}>
      <defs>
        <linearGradient id={`a${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={pad} y1={pad + h * g} x2={width - pad} y2={pad + h * g} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />)}
      <path d={area} fill={`url(#a${gid})`} />
      <polyline points={line.join(" ")} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 5px ${color})` }} />
      {showDots && <circle cx={x(values.length - 1)} cy={y(values[values.length - 1]!)} r="4" fill={color} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />}
    </svg>
  );
}

/* ---- Heatmap (generic grid of intensity cells) --------------------------- */
export function Heatmap({
  cells, cols, colorScale = "iron", cellLabel,
}: { cells: { label: string; value: number }[]; cols: number; colorScale?: "iron" | "cool"; cellLabel?: boolean }) {
  const maxV = Math.max(1, ...cells.map((c) => c.value));
  const base = colorScale === "cool" ? "78,168,255" : "255,75,58";
  return (
    <div className="cx-heat" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
      {cells.map((c, i) => {
        const t = c.value / maxV;
        return (
          <div key={i} className="cx-heat__cell" style={{ background: c.value === 0 ? "rgba(255,255,255,0.03)" : `rgba(${base}, ${0.12 + t * 0.78})` }} title={`${c.label}: ${c.value}`}>
            {cellLabel && c.value > 0 ? c.value : ""}
          </div>
        );
      })}
    </div>
  );
}

/* ---- Network graph (deterministic radial layout of real nodes) ----------- */
export function NetworkGraph({
  center, nodes, size = 360,
}: { center: { label: string }; nodes: { id: string; label: string; weight?: number; color?: string }[]; size?: number }) {
  const cx = size / 2;
  const cy = size / 2;
  if (nodes.length === 0) return <div className="cx-hint">No related assets to map yet.</div>;
  const ring = Math.min(size, size) / 2 - 44;
  const placed = nodes.slice(0, 14).map((n, i, arr) => {
    const a = (i / arr.length) * 2 * Math.PI - Math.PI / 2;
    const rr = ring * (arr.length > 7 && i % 2 ? 0.66 : 1);
    return { ...n, x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr };
  });
  return (
    <svg className="cx-net" width="100%" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Asset relationship map">
      {placed.map((n) => <line key={`e${n.id}`} className="cx-net__edge" x1={cx} y1={cy} x2={n.x} y2={n.y} strokeWidth={1 + (n.weight ?? 0) * 0.5} />)}
      {placed.map((n) => (
        <g key={n.id} className="cx-net__node">
          <circle cx={n.x} cy={n.y} r={6 + Math.min(6, (n.weight ?? 0))} fill={n.color ?? "var(--ofs-viz-azure)"} opacity="0.9" style={{ filter: `drop-shadow(0 0 5px ${n.color ?? "rgba(78,168,255,0.6)"})` }}>
            <title>{`${n.label}${n.weight ? ` · ${n.weight}` : ""}`}</title>
          </circle>
        </g>
      ))}
      <circle cx={cx} cy={cy} r="16" fill="var(--ofs-iron)" style={{ filter: "drop-shadow(0 0 10px rgba(255,61,46,0.7))" }} />
      <text x={cx} y={cy + 30} textAnchor="middle" className="cx-net__label" style={{ fill: "var(--ofs-text)" }}>{center.label}</text>
    </svg>
  );
}

/* ---- Timeline (chronological events) ------------------------------------- */
export function Timeline({ items }: { items: { title: ReactNode; meta?: ReactNode; color?: string }[] }) {
  if (items.length === 0) return <div className="cx-hint">No recent activity.</div>;
  return (
    <div className="cx-tl">
      {items.map((it, i) => (
        <div key={i} className="cx-tl__item">
          <span className="cx-tl__dot" style={it.color ? { background: it.color, boxShadow: `0 0 8px ${it.color}` } : undefined} />
          <div className="cx-tl__t">{it.title}</div>
          {it.meta ? <div className="cx-tl__m">{it.meta}</div> : null}
        </div>
      ))}
    </div>
  );
}

/* ---- Stat ring (compact proportion meter) -------------------------------- */
export function StatRing({ value, max = 100, size = 64, color = "var(--ofs-iron)", label }: { value: number; max?: number; size?: number; color?: string; label?: ReactNode }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, max === 0 ? 0 : value / max));
  const cx = size / 2;
  return (
    <div className="cx-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${value} of ${max}`}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="5" />
        <circle cx={cx} cy={cx} r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${c * p} ${c - c * p}`} transform={`rotate(-90 ${cx} ${cx})`} style={{ filter: `drop-shadow(0 0 4px ${color})`, transition: "stroke-dasharray 700ms cubic-bezier(0.16,1,0.3,1)" }} />
      </svg>
      <span className="cx-ring__v">{label ?? value}</span>
    </div>
  );
}
