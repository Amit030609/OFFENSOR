/**
 * Site-wide facts and navigation. Kept deliberately free of invented facts:
 * no fabricated addresses, phone numbers, headcounts, funding, customers or
 * certifications. The real contact channel is the demo/contact form, which
 * persists to the platform with an audit trail (see the contact page + API).
 */
import { PRODUCT_GROUPS, productsInGroup } from "./products.js";

export const SITE = {
  name: "Offensor",
  domain: "offensor.com",
  baseUrl: "https://offensor.com",
  tagline: "The unified platform for provable cybersecurity.",
  description:
    "Offensor is one integrated platform for cybersecurity and digital resilience — authorised assessment, continuous validation, cryptographically signed evidence, governance, exposure monitoring and a unified command centre.",
} as const;

/**
 * Where "Customer Login" sends an existing customer: the operator console's
 * sign-in screen. Build-time configurable via VITE_CONSOLE_URL so the same
 * site build points at local, staging or production consoles. The default is
 * the console path on the primary domain; locally the console runs separately
 * (see INSTALL.md) — set VITE_CONSOLE_URL=http://127.0.0.1:4174/#/login then.
 */
export const CONSOLE_LOGIN_URL: string =
  (typeof import.meta !== "undefined" && (import.meta as { env?: Record<string, string> }).env?.VITE_CONSOLE_URL) ||
  "https://console.offensor.com/#/login";

/** Primary header navigation (only destinations that exist are linked). */
export interface NavItem {
  label: string;
  to: string;
}

export const PRIMARY_NAV: NavItem[] = [
  { label: "Platform", to: "/platform" },
  { label: "Products", to: "/platform#products" },
  { label: "Solutions", to: "/solutions" },
  { label: "Industries", to: "/industries" },
  { label: "Technology", to: "/technology" },
  { label: "Company", to: "/company" },
];

/** The products mega-menu, grouped exactly as the ecosystem is organised. */
export function productMega() {
  return PRODUCT_GROUPS.map((g) => ({
    group: g,
    products: productsInGroup(g.key),
  }));
}

export interface FooterColumn {
  heading: string;
  links: { label: string; to: string }[];
}

export function footerColumns(): FooterColumn[] {
  return [
    {
      heading: "Platform",
      links: [
        { label: "Platform overview", to: "/platform" },
        { label: "Technology", to: "/technology" },
        { label: "AI", to: "/ai" },
        { label: "Security & trust", to: "/security" },
        { label: "Integrations", to: "/integrations" },
      ],
    },
    {
      heading: "Products",
      links: [
        { label: "Engine — assessment", to: "/products/engine" },
        { label: "Arena", to: "/products/arena" },
        { label: "Forecast", to: "/products/forecast" },
        { label: "Compliance Hub", to: "/products/compliance" },
        { label: "DarkWatch", to: "/products/darkwatch" },
      ],
    },
    {
      heading: "Solutions",
      links: [
        { label: "Continuous validation", to: "/solutions/continuous-validation" },
        { label: "Provable compliance", to: "/solutions/provable-compliance" },
        { label: "Exposure management", to: "/solutions/exposure-management" },
        { label: "Security for AI", to: "/solutions/ai-security" },
        { label: "All solutions", to: "/solutions" },
      ],
    },
    {
      heading: "Industries",
      links: [
        { label: "Financial services", to: "/industries/financial-services" },
        { label: "Government", to: "/industries/government" },
        { label: "Critical infrastructure", to: "/industries/critical-infrastructure" },
        { label: "Healthcare", to: "/industries/healthcare" },
        { label: "All industries", to: "/industries" },
      ],
    },
    {
      heading: "Company",
      links: [
        { label: "About Offensor", to: "/company" },
        { label: "Partners & MSSP", to: "/partners" },
        { label: "Resources", to: "/resources" },
        { label: "Sovereign deployment", to: "/products/sovereign" },
        { label: "Request a demo", to: "/contact" },
      ],
    },
  ];
}
