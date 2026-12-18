import { useState } from "react";
import { PageHead, Card, Badge, Loading, ErrorNote, Empty, Drawer, Field, useToast } from "../../components/ui.js";
import { relTime } from "../../format.js";
import { useAsync } from "../../hooks.js";
import { platformApi, PlatformApiError, type PlatformOrgDetail } from "../platformClient.js";

const ROLES = ["owner", "admin", "operator", "analyst", "viewer"];

function statusKind(s: string): string {
  return s === "active" ? "ok" : s === "suspended" ? "declining" : "neutral";
}

export function PlatformOrganizations() {
  const toast = useToast();
  const list = useAsync(() => platformApi.organizations(), []);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create() {
    setErr(null);
    setBusy(true);
    try {
      const r = await platformApi.createOrganization(name.trim(), slug.trim().toLowerCase());
      toast.push("ok", `Created ${r.organization.name}`);
      setCreating(false);
      setName(""); setSlug("");
      list.reload();
      setOpenId(r.organization.id);
    } catch (e) {
      setErr(e instanceof PlatformApiError ? e.message : "could not create organisation");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHead
        eyebrow="Platform"
        title="Organisations"
        sub="Create and administer customer organisations. Each is fully isolated; you manage lifecycle and membership, not their security data."
        actions={<button className="ofs-btn ofs-btn--primary ofs-btn--sm" onClick={() => setCreating(true)}>New organisation</button>}
      />

      {list.error ? <ErrorNote message={list.error} /> : null}
      {list.loading && !list.data ? <Loading label="Loading organisations" /> : null}

      {list.data ? (
        list.data.items.length === 0 ? (
          <Empty title="No customer organisations yet" hint="Create your first customer organisation to begin onboarding." action={<button className="ofs-btn ofs-btn--primary" onClick={() => setCreating(true)}>New organisation</button>} />
        ) : (
          <Card pad0>
            <table className="cx-table">
              <thead><tr><th>Organisation</th><th>Slug</th><th>Status</th><th>Users</th><th>Created</th><th></th></tr></thead>
              <tbody>
                {list.data.items.map((o) => (
                  <tr key={o.id}>
                    <td style={{ fontWeight: 600 }}>{o.name}</td>
                    <td className="cx-muted">{o.slug}</td>
                    <td><Badge kind={statusKind(o.status)}>{o.status}</Badge></td>
                    <td>{o.userCount}</td>
                    <td title={o.createdAt}>{relTime(o.createdAt)}</td>
                    <td style={{ textAlign: "right" }}>
                      <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => setOpenId(o.id)}>Manage</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )
      ) : null}

      {creating ? (
        <Drawer title="New customer organisation" onClose={() => setCreating(false)}>
          {err ? <ErrorNote message={err} /> : null}
          <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="cx-stack">
            <Field label="Organisation name">
              <input className="ofs-input" value={name} onChange={(e) => { setName(e.target.value); if (!slug) setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")); }} required />
            </Field>
            <Field label="Slug" hint="Lowercase letters, digits and hyphens. Used in identifiers.">
              <input className="ofs-input" value={slug} onChange={(e) => setSlug(e.target.value)} required />
            </Field>
            <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>{busy ? "Creating…" : "Create organisation"}</button>
          </form>
        </Drawer>
      ) : null}

      {openId ? <OrgDetailDrawer orgId={openId} onClose={() => setOpenId(null)} onChanged={() => list.reload()} /> : null}
    </div>
  );
}

function OrgDetailDrawer({ orgId, onClose, onChanged }: { orgId: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const detail = useAsync<{ organization: PlatformOrgDetail }>(() => platformApi.organization(orgId), [orgId]);
  const [inviting, setInviting] = useState(false);

  async function setStatus(status: "active" | "suspended" | "closed") {
    try {
      await platformApi.setOrgStatus(orgId, status);
      toast.push("ok", `Organisation ${status}`);
      detail.reload();
      onChanged();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "action failed");
    }
  }
  async function changeRole(userId: string, role: string) {
    try {
      await platformApi.setMemberRole(orgId, userId, role);
      toast.push("ok", "Role updated");
      detail.reload();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "could not change role");
    }
  }
  async function toggleUser(userId: string, status: string) {
    const next = status === "active" ? "disabled" : "active";
    try {
      await platformApi.setUserStatus(userId, next);
      toast.push("ok", next === "disabled" ? "User deactivated" : "User activated");
      detail.reload();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "could not update user");
    }
  }

  const org = detail.data?.organization;

  return (
    <Drawer title={org ? org.name : "Organisation"} onClose={onClose}>
      {detail.loading && !org ? <Loading /> : null}
      {detail.error ? <ErrorNote message={detail.error} /> : null}
      {org ? (
        <div className="cx-stack">
          <div className="cx-row" style={{ gap: 10, alignItems: "center" }}>
            <Badge kind={statusKind(org.status)}>{org.status}</Badge>
            <span className="cx-muted">{org.slug}</span>
            <span className="cx-muted">· {org.userCount} users · {org.workspaces} workspaces</span>
          </div>

          <div className="cx-row" style={{ gap: 8 }}>
            {org.status !== "active" ? (
              <button className="ofs-btn ofs-btn--sm ofs-btn--primary" onClick={() => void setStatus("active")}>Activate</button>
            ) : (
              <button className="ofs-btn ofs-btn--sm ofs-btn--danger" onClick={() => void setStatus("suspended")}>Suspend</button>
            )}
            <button className="ofs-btn ofs-btn--sm ofs-btn--ghost" onClick={() => setInviting(true)}>Invite user</button>
          </div>

          <h3 className="cx-card__title" style={{ marginTop: 10 }}>Users</h3>
          <table className="cx-table">
            <thead><tr><th>User</th><th>Role</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {org.users.length === 0 ? (
                <tr><td colSpan={4} className="cx-muted">No users yet — invite the first administrator.</td></tr>
              ) : org.users.map((u) => (
                <tr key={u.id}>
                  <td><div style={{ fontWeight: 600 }}>{u.displayName}</div><div className="cx-muted">{u.email}</div></td>
                  <td>
                    <select className="ofs-select" value={u.role} onChange={(e) => void changeRole(u.id, e.target.value)}>
                      {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </td>
                  <td><Badge kind={u.status === "active" ? "ok" : "neutral"}>{u.status}</Badge></td>
                  <td style={{ textAlign: "right" }}>
                    <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" onClick={() => void toggleUser(u.id, u.status)}>
                      {u.status === "active" ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {inviting ? <InviteUser orgId={orgId} onDone={() => { setInviting(false); detail.reload(); onChanged(); }} onCancel={() => setInviting(false)} /> : null}
        </div>
      ) : null}
    </Drawer>
  );
}

function InviteUser({ orgId, onDone, onCancel }: { orgId: string; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState("owner");
  const [initialPassword, setInitialPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit() {
    setErr(null);
    setBusy(true);
    try {
      const r = await platformApi.inviteUser(orgId, { email: email.trim(), displayName: displayName.trim(), role, initialPassword });
      toast.push("ok", `Invited ${r.user.email}`);
      onDone();
    } catch (e) {
      setErr(e instanceof PlatformApiError ? e.message : "could not invite user");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cx-card" style={{ marginTop: 12 }}>
      <h3 className="cx-card__title">Invite user</h3>
      <p className="cx-hint" style={{ marginTop: 0 }}>
        Sets an initial password the user signs in with. Email-based self-service invitations arrive with the mail service.
      </p>
      {err ? <ErrorNote message={err} /> : null}
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="cx-stack">
        <Field label="Name"><input className="ofs-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required /></Field>
        <Field label="Email"><input className="ofs-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Role">
          <select className="ofs-select" value={role} onChange={(e) => setRole(e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Initial password" hint="Minimum 10 characters. Share securely; the user can change it after signing in.">
          <input className="ofs-input" type="text" value={initialPassword} onChange={(e) => setInitialPassword(e.target.value)} required />
        </Field>
        <div className="cx-row" style={{ gap: 8 }}>
          <button className="ofs-btn ofs-btn--primary" type="submit" disabled={busy}>{busy ? "Inviting…" : "Invite"}</button>
          <button className="ofs-btn ofs-btn--ghost" type="button" onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </div>
  );
}
