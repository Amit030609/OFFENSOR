/**
 * Signature figures — the crafted, brand-specific visuals that lift the site
 * above a template. The aperture motif echoes the Offensor mark; the diagrams
 * are hand-authored schematics of the real architecture and evidence flow
 * (labelled illustrative where they depict a concept rather than live data).
 */
import type { ReactNode } from "react";

export function SectionIndex({ n, label }: { n: string; label: string }) {
  return (
    <div className="sx">
      <span className="sx__n">§{n}</span>
      <span>{label}</span>
      <span className="sx__rule" />
    </div>
  );
}

export function Reticle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={className ? `reticle ${className}` : "reticle"}>
      <span className="reticle__tr" />
      <span className="reticle__bl" />
      {children}
    </div>
  );
}

export function Pull({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <p className={wide ? "pull pull--wide" : "pull"}>{children}</p>;
}

/** Concentric aperture echoing the logo — a quiet background signature. */
export function ApertureMotif() {
  const rings = [280, 232, 184, 136];
  return (
    <svg className="hero__aperture" viewBox="0 0 600 600" aria-hidden="true">
      {rings.map((r, i) => (
        <circle key={r} className={i === 1 ? "ring-accent" : "ring"} cx="300" cy="300" r={r} />
      ))}
      {/* crosshair ticks */}
      {[0, 90, 180, 270].map((deg) => {
        const a = (deg * Math.PI) / 180;
        const x1 = 300 + Math.cos(a) * 120;
        const y1 = 300 + Math.sin(a) * 120;
        const x2 = 300 + Math.cos(a) * 296;
        const y2 = 300 + Math.sin(a) * 296;
        return <line key={deg} className="tick" x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
      {/* the mark's rotated square */}
      <rect x="282" y="282" width="36" height="36" transform="rotate(-38 300 300)" fill="#FF3D2E" opacity="0.9" />
    </svg>
  );
}

/** Accurate schematic of the platform: foundations → backbones → experience. */
export function ArchitectureDiagram() {
  return (
    <svg className="diagram" viewBox="0 0 960 440" role="img" aria-label="Offensor platform architecture: shared foundations feed the Proof and Engine backbones and the products, exposed through one API gateway to the console, website and Command Centre.">
      {/* band labels */}
      <text className="lbl-mut" x="20" y="28">FOUNDATIONS</text>
      <text className="lbl-mut" x="372" y="28">BACKBONES &amp; PRODUCTS</text>
      <text className="lbl-mut" x="788" y="28">EXPERIENCE</text>

      {/* foundations stack */}
      {[
        ["platform-core", 56],
        ["data · RLS tenancy", 104],
        ["iam · RBAC/ABAC", 152],
        ["assets · audit · events", 200],
        ["evidence-schema", 248],
      ].map(([t, y]) => (
        <g key={t as string}>
          <rect className="node" x="20" y={(y as number) - 18} width="236" height="34" rx="8" />
          <text className="lbl" x="36" y={(y as number) + 4}>{t}</text>
        </g>
      ))}

      {/* backbones */}
      <rect className="node node-accent" x="360" y="70" width="230" height="46" rx="10" />
      <text className="lbl" x="378" y="92">Proof</text>
      <text className="lbl-mut" x="378" y="106">signed evidence backbone</text>

      <rect className="node node-accent" x="360" y="140" width="230" height="46" rx="10" />
      <text className="lbl" x="378" y="162">Engine</text>
      <text className="lbl-mut" x="378" y="176">authorised orchestration</text>

      {/* products row */}
      {[
        ["Arena", 360, 230],
        ["Forecast", 474, 230],
        ["Compliance", 360, 286],
        ["Trust · Elite", 474, 286],
        ["Sovereign", 360, 342],
        ["Labs · Partners", 474, 342],
      ].map(([t, x, y]) => (
        <g key={`${t}${x}`}>
          <rect className="node" x={x as number} y={(y as number) - 17} width="104" height="34" rx="8" />
          <text className="lbl" x={(x as number) + 14} y={(y as number) + 4} style={{ fontSize: 10 }}>{t}</text>
        </g>
      ))}

      {/* API gateway */}
      <rect className="node" x="690" y="150" width="86" height="120" rx="10" />
      <text className="lbl" x="710" y="206" transform="rotate(-90 710 206)">API gateway</text>

      {/* experience */}
      {[
        ["Command Centre", 70],
        ["Console", 140],
        ["Website", 210],
      ].map(([t, y]) => (
        <g key={t as string}>
          <rect className="node" x="810" y={(y as number) - 17} width="130" height="34" rx="8" />
          <text className="lbl" x="826" y={(y as number) + 4} style={{ fontSize: 10 }}>{t}</text>
        </g>
      ))}

      {/* wires: foundations -> backbones */}
      <path className="wire" d="M256 152 C320 152 300 93 360 93" />
      <path className="wire" d="M256 200 C320 200 300 163 360 163" />
      <path className="wire-accent" d="M256 248 C320 248 300 206 360 206" />

      {/* products -> Proof (evidence) accent */}
      <path className="wire-accent" d="M412 213 C412 150 470 140 475 116" opacity="0.5" />

      {/* backbones/products -> API */}
      <path className="wire" d="M590 93 C650 93 650 170 690 180" />
      <path className="wire" d="M590 163 C650 163 650 190 690 200" />
      <path className="wire" d="M578 300 C650 300 650 240 690 236" />

      {/* API -> experience */}
      <path className="wire-accent" d="M776 180 C800 120 800 90 810 87" />
      <path className="wire" d="M776 205 C800 175 800 145 810 157" />
      <path className="wire" d="M776 230 C800 230 800 205 810 210" />

      {/* flow dots */}
      <circle className="dot" cx="308" cy="227" r="2.4" />
      <circle className="dot" cx="793" cy="134" r="2.4" />
    </svg>
  );
}

/** Illustrative evidence lifecycle: finding → signed evidence → score → control. */
export function EvidenceFlowDiagram() {
  const stages: { t: string; s: string }[] = [
    { t: "Finding", s: "from any product" },
    { t: "Signed evidence", s: "sha256 · merkle · ed25519" },
    { t: "Offensor Score", s: "evidence-weighted" },
    { t: "Control coverage", s: "framework mapping" },
  ];
  return (
    <svg className="diagram" viewBox="0 0 960 150" role="img" aria-label="Illustrative evidence lifecycle: a finding becomes signed evidence, which is scored and mapped to controls.">
      {stages.map((st, i) => {
        const x = 20 + i * 238;
        return (
          <g key={st.t}>
            <rect className={i === 1 ? "node node-accent" : "node"} x={x} y="40" width="200" height="60" rx="12" />
            <text className="lbl" x={x + 18} y="72">{st.t}</text>
            <text className="lbl-mut" x={x + 18} y="88">{st.s}</text>
            {i < stages.length - 1 ? (
              <g>
                <line className="wire-accent" x1={x + 200} y1="70" x2={x + 238} y2="70" />
                <path className="wire-accent" d={`M${x + 232} 65 L${x + 238} 70 L${x + 232} 75`} />
              </g>
            ) : null}
          </g>
        );
      })}
      <circle className="dot" cx="228" cy="70" r="3" />
    </svg>
  );
}
