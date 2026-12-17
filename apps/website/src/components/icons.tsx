/**
 * A small, dependency-free icon set. Clean 1.5px stroke geometry at 24px,
 * currentColor-driven so icons inherit their context. No icon library.
 */
import type { ProductKey } from "../content/products.js";

type IconProps = { size?: number; className?: string };

function svg(path: ReactChildren, size: number, className?: string) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {path}
    </svg>
  );
}
type ReactChildren = import("react").ReactNode;

export const ArrowRight = ({ size = 16, className }: IconProps) =>
  svg(
    <>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </>,
    size,
    className ? `w-arrow ${className}` : "w-arrow",
  );

export const Caret = ({ size = 14, className }: IconProps) =>
  svg(<path d="M6 9l6 6 6-6" />, size, className ? `site-nav__caret ${className}` : "site-nav__caret");

export const Check = ({ size = 18, className }: IconProps) =>
  svg(<path d="M4 12.5l5 5L20 6.5" />, size, className);

export const Menu = ({ size = 20, className }: IconProps) =>
  svg(
    <>
      <path d="M3 6h18" />
      <path d="M3 12h18" />
      <path d="M3 18h18" />
    </>,
    size,
    className,
  );

export const Close = ({ size = 20, className }: IconProps) =>
  svg(
    <>
      <path d="M5 5l14 14" />
      <path d="M19 5L5 19" />
    </>,
    size,
    className,
  );

export const Shield = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </>,
    size,
    className,
  );

export const Lock = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </>,
    size,
    className,
  );

export const Layers = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 13l9 5 9-5" />
    </>,
    size,
    className,
  );

export const Fingerprint = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <path d="M6 11a6 6 0 0112 0v1" />
      <path d="M9 11a3 3 0 016 0v2a7 7 0 01-1.2 4" />
      <path d="M12 11v3a9 9 0 01-1.5 5" />
      <path d="M7.5 15.5A8 8 0 007 13v-2" />
    </>,
    size,
    className,
  );

export const Grid = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.2" />
      <rect x="13" y="4" width="7" height="7" rx="1.2" />
      <rect x="4" y="13" width="7" height="7" rx="1.2" />
      <rect x="13" y="13" width="7" height="7" rx="1.2" />
    </>,
    size,
    className,
  );

export const Flow = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <circle cx="6" cy="6" r="2.2" />
      <circle cx="18" cy="18" r="2.2" />
      <path d="M8.2 6H15a3 3 0 013 3v6.8" />
      <path d="M12 12h3.8" />
    </>,
    size,
    className,
  );

export const Broadcast = ({ size = 18, className }: IconProps) =>
  svg(
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M7.8 7.8a6 6 0 000 8.4" />
      <path d="M16.2 16.2a6 6 0 000-8.4" />
      <path d="M5 5a9.5 9.5 0 000 14" />
      <path d="M19 19a9.5 9.5 0 000-14" />
    </>,
    size,
    className,
  );

/** One distinct glyph per product, drawn from its core idea. */
export function ProductGlyph({ product, size = 22, className }: { product: ProductKey } & IconProps) {
  const map: Record<ProductKey, ReactChildren> = {
    command: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    proof: (
      <>
        <path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
    engine: (
      <>
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
      </>
    ),
    arena: (
      <>
        <path d="M3 17l5-6 4 4 5-8 4 5" />
        <path d="M3 21h18" />
      </>
    ),
    forecast: (
      <>
        <path d="M3 16c3 0 3-6 6-6s3 4 6 4 3-6 6-6" />
        <path d="M3 20h18" />
        <path d="M18 4l3 2-3 2" />
      </>
    ),
    compliance: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M9 8h6M9 12h6M9 16h3" />
      </>
    ),
    trust: (
      <>
        <path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3z" />
        <circle cx="12" cy="11" r="2" />
        <path d="M12 13v3" />
      </>
    ),
    elite: (
      <>
        <circle cx="12" cy="8" r="3.4" />
        <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
      </>
    ),
    sovereign: (
      <>
        <path d="M12 3C7 6 4 6 4 6v6c0 4.5 3.5 7.5 8 9 4.5-1.5 8-4.5 8-9V6s-3 0-8-3z" />
        <path d="M12 7v8M8.5 11h7" />
      </>
    ),
    labs: (
      <>
        <path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3" />
        <path d="M7.5 15h9" />
      </>
    ),
    partners: (
      <>
        <circle cx="8" cy="9" r="3" />
        <circle cx="16" cy="9" r="3" />
        <path d="M3 19c0-2.8 2.2-5 5-5M21 19c0-2.8-2.2-5-5-5" />
      </>
    ),
    darkwatch: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      </>
    ),
  };
  return svg(map[product], size, className);
}
