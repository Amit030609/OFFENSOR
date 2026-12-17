/** Client for the public lead endpoint. The dev/preview server proxies /api. */
export interface LeadPayload {
  name: string;
  email: string;
  company?: string;
  role?: string;
  interest?: string;
  message?: string;
  consent: boolean;
  /** Honeypot — must stay empty for real users. */
  company_url?: string;
}

export interface LeadResult {
  ok: boolean;
  status: number;
  id?: string;
  error?: string;
}

export async function submitLead(payload: LeadPayload): Promise<LeadResult> {
  try {
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => null)) as
      | { ok?: boolean; id?: string; error?: { message?: string } }
      | null;
    if (res.ok && body?.ok) {
      return { ok: true, status: res.status, ...(body.id ? { id: body.id } : {}) };
    }
    if (res.status === 429) {
      return { ok: false, status: 429, error: "Too many submissions from your network. Please try again shortly." };
    }
    return {
      ok: false,
      status: res.status,
      error: body?.error?.message ?? "We couldn't submit the form. Please try again.",
    };
  } catch {
    return { ok: false, status: 0, error: "Network error — please check your connection and try again." };
  }
}
