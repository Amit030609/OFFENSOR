/**
 * Composed, presentational primitives shared across pages. All styling lives in
 * site.css on top of the design-system tokens. Nothing here fabricates data.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "../site/router.js";
import { ArrowRight } from "./icons.js";

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className ? `w-container ${className}` : "w-container"}>{children}</div>;
}

type Tone = "light" | "dark" | "ink" | "paper";
export function Section({
  children,
  tone = "light",
  tight,
  id,
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  tight?: boolean;
  id?: string;
  className?: string;
}) {
  const toneClass = tone === "dark" ? " w-section--dark" : tone === "ink" ? " w-section--ink" : "";
  const cls = `w-section${tight ? " w-section--tight" : ""}${toneClass}${className ? " " + className : ""}`;
  return (
    <section id={id} className={cls}>
      <Container>{children}</Container>
    </section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="w-eyebrow">{children}</p>;
}

export function SectionHead({
  eyebrow,
  title,
  lead,
  align,
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  align?: "center";
}) {
  return (
    <div className="w-section-head" style={align === "center" ? { marginInline: "auto", textAlign: "center" } : undefined}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <h2 className="w-h2">{title}</h2>
      {lead ? <p className="w-lead" style={align === "center" ? { marginInline: "auto" } : undefined}>{lead}</p> : null}
    </div>
  );
}

type BtnVariant = "primary" | "light" | "outline" | "ghost";
export function Button({
  to,
  href,
  children,
  variant = "primary",
  size,
  arrow,
  onClick,
  type,
}: {
  to?: string;
  href?: string;
  children: ReactNode;
  variant?: BtnVariant;
  size?: "lg";
  arrow?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  const cls = `w-btn w-btn--${variant}${size === "lg" ? " w-btn--lg" : ""}`;
  const inner = (
    <>
      {children}
      {arrow ? <ArrowRight /> : null}
    </>
  );
  if (to) {
    return (
      <Link to={to} className={cls}>
        {inner}
      </Link>
    );
  }
  if (href) {
    return (
      <a href={href} className={cls} rel="noopener">
        {inner}
      </a>
    );
  }
  return (
    <button className={cls} onClick={onClick} type={type ?? "button"}>
      {inner}
    </button>
  );
}

export function TextLink({
  to,
  children,
  accent,
}: {
  to: string;
  children: ReactNode;
  accent?: boolean;
}) {
  return (
    <Link to={to} className={accent ? "w-textlink w-textlink--accent" : "w-textlink"}>
      {children}
      <ArrowRight />
    </Link>
  );
}

/** Reveal-on-scroll wrapper. Content renders visible; JS adds a gentle entrance. */
export function Reveal({ children, className, delay }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setShown(true);
    };
    // If it's already within (or near) the viewport at mount, show immediately.
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < vh * 0.92 && rect.bottom > 0) {
      show();
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      show();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          show();
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0 },
    );
    io.observe(el);
    // Guaranteed fallback: content is never hidden for long, whatever happens.
    const t = window.setTimeout(show, 1400);
    return () => {
      io.disconnect();
      window.clearTimeout(t);
    };
  }, []);
  return (
    <div
      ref={ref}
      className={`reveal${shown ? " is-in" : ""}${className ? " " + className : ""}`}
      style={delay && shown ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

export function CtaBand({
  title,
  lead,
  primary,
  secondary,
}: {
  title: ReactNode;
  lead?: ReactNode;
  primary: { label: string; to: string };
  secondary?: { label: string; to: string };
}) {
  return (
    <section className="cta-band w-section">
      <Container>
        <div className="cta-band__inner">
          <Eyebrow>Get started</Eyebrow>
          <h2>{title}</h2>
          {lead ? <p className="w-lead" style={{ marginInline: "auto" }}>{lead}</p> : null}
          <div className="cta-band__row">
            <Button to={primary.to} variant="primary" size="lg" arrow>
              {primary.label}
            </Button>
            {secondary ? (
              <Button to={secondary.to} variant="outline" size="lg">
                {secondary.label}
              </Button>
            ) : null}
          </div>
        </div>
      </Container>
    </section>
  );
}
