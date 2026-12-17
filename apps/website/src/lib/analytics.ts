/**
 * Analytics readiness — a privacy-respecting, provider-agnostic event queue.
 *
 * This deliberately ships NO third-party tracker and sets NO cookies. It simply
 * records events into a small in-memory buffer and mirrors them onto
 * `window.dataLayer`, so a real analytics provider can be connected later by
 * reading that queue — without changing any page code. Until a provider is
 * wired, this is a no-op as far as the visitor is concerned.
 *
 * No personal data is captured here: page paths and coarse event names only.
 */
export interface AnalyticsEvent {
  event: string;
  props?: Record<string, string | number | boolean>;
  ts: number;
}

type DataLayerWindow = typeof window & {
  dataLayer?: unknown[];
  __ofsAnalytics?: AnalyticsEvent[];
};

export function track(event: string, props?: Record<string, string | number | boolean>): void {
  if (typeof window === "undefined") return; // never run during SSR/prerender
  const w = window as DataLayerWindow;
  const entry: AnalyticsEvent = { event, ts: Date.now(), ...(props ? { props } : {}) };
  (w.__ofsAnalytics ||= []).push(entry);
  (w.dataLayer ||= []).push({ event, ...(props ?? {}) });
}

export function trackPageview(path: string): void {
  track("page_view", { path });
}
