import { useEffect, useRef } from "react";

/**
 * An ambient "cyber intelligence environment" for the entry screens: a slow,
 * low-density node field with proximity links, drawn on a canvas. It is
 * deliberately restrained (no gratuitous motion), caps its own frame rate, and
 * fully disables animation under prefers-reduced-motion — rendering a single
 * static frame instead. Purely decorative; it carries no data.
 */
export function EntryBackground() {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas0 = ref.current;
    if (!canvas0) return;
    const canvas: HTMLCanvasElement = canvas0;
    const ctx0 = canvas.getContext("2d");
    if (!ctx0) return;
    const ctx: CanvasRenderingContext2D = ctx0;

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);

    type P = { x: number; y: number; vx: number; vy: number };
    let pts: P[] = [];

    function seed() {
      const count = Math.max(22, Math.min(46, Math.floor((w * h) / 26000)));
      pts = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18,
      }));
    }
    function resize() {
      const parent = canvas.parentElement;
      w = parent?.clientWidth ?? canvas.clientWidth;
      h = parent?.clientHeight ?? canvas.clientHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function frame() {
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
      }
      // links
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i]!, b = pts[j]!;
          const dx = a.x - b.x, dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 150 * 150) {
            const o = (1 - Math.sqrt(d2) / 150) * 0.22;
            ctx.strokeStyle = `rgba(255,80,66,${o.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
        }
      }
      // nodes
      for (const p of pts) {
        ctx.fillStyle = "rgba(255,120,105,0.55)";
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2); ctx.fill();
      }
    }

    let last = 0;
    function loop(t: number) {
      // cap ~30fps
      if (t - last > 33) { frame(); last = t; }
      raf = requestAnimationFrame(loop);
    }

    resize();
    if (reduce) { frame(); }
    else { raf = requestAnimationFrame(loop); }

    const onResize = () => { dpr = Math.min(window.devicePixelRatio || 1, 2); resize(); if (reduce) frame(); };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); };
  }, []);

  return <canvas ref={ref} className="cx-entry__canvas" aria-hidden />;
}
