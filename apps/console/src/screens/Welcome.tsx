import { PageHead, Card, Badge, Donut, Loading } from "../components/ui.js";
import { useAuth } from "../auth.js";
import { useAsync } from "../hooks.js";
import { api } from "../api.js";
import { navigate } from "../router.js";

/**
 * Guided onboarding. A first-login journey built AROUND the existing product —
 * each step links to the real screen that does the work, and completion is
 * derived from live data, so the journey is naturally resumable: leave and come
 * back and your progress reflects what you've actually set up. No demo data is
 * ever shown as real findings.
 */
interface Step {
  key: string;
  title: string;
  body: string;
  cta: string;
  to: string;
  done: boolean;
  skip?: boolean;
}

export function Welcome() {
  const { session } = useAuth();
  const isAdmin = session?.role === "owner" || session?.role === "admin";

  // Load the live signals that tell us what's already configured. Each is
  // tolerated independently so a permission or empty result never breaks the
  // page.
  const data = useAsync(async () => {
    const [trust, scopes, overview, members] = await Promise.all([
      api.trustProfile().catch(() => ({ profile: null })),
      api.exposureScopes().catch(() => ({ scopes: [] })),
      api.exposureOverview().catch(() => ({ overview: null as null | { surface: { total: number }; exposures: { total: number } } })),
      isAdmin ? api.adminMembers().catch(() => ({ members: [] })) : Promise.resolve({ members: [] }),
    ]);
    return { trust, scopes, overview, members };
  }, [isAdmin]);

  const profileSet = Boolean(data.data?.trust.profile?.legalName);
  const teamInvited = (data.data?.members.members.length ?? 0) > 1;
  const scopeSet = (data.data?.scopes.scopes.length ?? 0) > 0;
  const overview = data.data?.overview.overview;
  const surfaceDiscovered = Boolean(overview && (overview.surface.total > 0 || overview.exposures.total > 0));

  const steps: Step[] = [
    {
      key: "profile",
      title: "Confirm your organisation profile",
      body: "Set your legal name and trust statement so reports and assurance documents are correctly attributed.",
      cta: "Open Trust Centre", to: "#/trust/centre", done: profileSet,
    },
    {
      key: "team",
      title: "Invite your team",
      body: "Add the people who will use Offensor and give each the right role. You can change roles any time.",
      cta: "Manage members", to: "#/admin", done: teamInvited, skip: !isAdmin,
    },
    {
      key: "scope",
      title: "Define your authorised scope",
      body: "Tell Offensor which domains and IP ranges you're authorised to assess. Everything we discover stays within what you authorise.",
      cta: "Add a scope", to: "#/exposure/scopes", done: scopeSet,
    },
    {
      key: "surface",
      title: "Discover your attack surface",
      body: "Run discovery to map your external assets and surface exposures, prioritised by real risk.",
      cta: "Open Exposure", to: "#/exposure", done: surfaceDiscovered,
    },
  ].filter((s) => !s.skip);

  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  return (
    <div>
      <PageHead
        eyebrow="Welcome to Offensor"
        title={session ? `Let's get set up` : "Welcome"}
        sub="A short, guided path to a working deployment. Each step opens the real tool that does the work — come back here any time to see your progress."
        actions={<button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => navigate("#/")}>Skip to dashboard</button>}
      />

      {data.loading && !data.data ? <Loading label="Checking your setup" /> : null}

      {data.data ? (
        <>
          <Card title={`Setup progress — ${doneCount} of ${steps.length} complete`}>
            <div style={{ display: "flex", gap: 28, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div style={{ textAlign: "center", flex: "0 0 auto" }}>
                <Donut
                  size={132}
                  caption="complete"
                  total={Math.round((doneCount / steps.length) * 100)}
                  segments={[
                    { label: "Complete", value: doneCount, color: "var(--ofs-success)" },
                    { label: "Remaining", value: steps.length - doneCount, color: "var(--ofs-border)" },
                  ]}
                />
              </div>
              <div className="cx-stack" style={{ flex: "1 1 420px", minWidth: 280 }}>
                {steps.map((s, i) => (
                  <div key={s.key} className="cx-row" style={{ alignItems: "flex-start", gap: 14, justifyContent: "space-between", padding: "12px 0", borderBottom: i < steps.length - 1 ? "1px solid var(--ofs-line)" : "none" }}>
                    <div className="cx-row" style={{ alignItems: "flex-start", gap: 12 }}>
                      <span className="cx-avatar" aria-hidden style={{ opacity: s.done ? 1 : 0.5, flex: "0 0 auto" }}>{s.done ? "✓" : i + 1}</span>
                      <div>
                        <div style={{ fontWeight: 600 }}>{s.title} {s.done ? <Badge kind="ok">Done</Badge> : null}</div>
                        <div className="cx-muted" style={{ maxWidth: 560 }}>{s.body}</div>
                      </div>
                    </div>
                    <button className={`ofs-btn ofs-btn--sm ${s.done ? "ofs-btn--ghost" : "ofs-btn--primary"}`} onClick={() => navigate(s.to)}>
                      {s.done ? "Review" : s.cta}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {allDone ? (
            <Card title="You're all set">
              <p className="cx-muted" style={{ marginTop: 0 }}>Your organisation is configured. Head to the Command Centre for your live security posture.</p>
              <button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/")}>Go to the dashboard</button>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
