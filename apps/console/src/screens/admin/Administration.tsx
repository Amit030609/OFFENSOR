import { useState } from "react";
import { api, type AdminMember, type Role } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { useAuth } from "../../auth.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Empty, Drawer, useToast } from "../../components/ui.js";
import { shortId } from "../../format.js";

/**
 * Organisation & user administration (M8.5). A thin, fully-audited exposure of
 * the IAM membership model: an owner or admin manages who belongs to their
 * organisation and what role each member holds. Every list and mutation is
 * tenant-scoped by RLS on the server, so this screen can only ever show and
 * touch the signed-in organisation's own members. The last owner cannot be
 * demoted or removed — the server rejects it — so the console surfaces that as
 * a guarded action rather than pretending it can happen.
 */

const MANAGE_ROLES: Role[] = ["owner", "admin", "operator", "analyst", "viewer"];
const ROLE_BADGE: Record<Role, string> = {
  owner: "running", admin: "running", operator: "neutral", analyst: "neutral", viewer: "neutral",
};
const ROLE_HINT: Record<Role, string> = {
  owner: "Full control, including administration and tenant erasure.",
  admin: "Manages members and operates every product.",
  operator: "Runs assessments and operates products; no member management.",
  analyst: "Reads findings and evidence across products.",
  viewer: "Read-only access.",
};

export function Administration() {
  const { session } = useAuth();
  const canManage = session?.role === "owner" || session?.role === "admin";
  const org = useAsync(() => api.adminOrganization(), []);
  const members = useAsync(() => api.adminMembers(), []);
  const [invite, setInvite] = useState(false);

  if (!canManage) {
    return (
      <>
        <PageHead eyebrow="Administration" title="Organisation & members" />
        <Card title="Restricted">
          <p style={{ margin: 0 }}>
            Organisation administration is available to owners and administrators. Your role
            (<strong>{session?.role ?? "—"}</strong>) does not include member management. Contact an
            administrator in your organisation if you need access changed.
          </p>
        </Card>
      </>
    );
  }

  const roster = members.data?.members ?? [];
  const ownerCount = roster.filter((m) => m.role === "owner").length;

  const reload = () => { members.reload(); };

  return (
    <>
      <PageHead
        eyebrow="Administration"
        title="Organisation & members"
        sub="Manage who belongs to this organisation and what each member can do. Roles are enforced end-to-end by the platform's access model, and every change here is recorded in the audit trail."
        actions={<button className="ofs-btn ofs-btn--primary" onClick={() => setInvite(true)}>Invite member</button>}
      />

      {org.loading ? <Loading /> : org.error ? <ErrorNote message={org.error} /> : org.data ? (
        <Card title="Organisation">
          <div className="cx-grid cx-grid--3">
            <Tile label="Name" value={org.data.organization.name} meta={org.data.organization.slug} />
            <Tile label="Identifier" value={shortId(org.data.organization.id, 10)} meta="tenant id" />
            <Tile label="Status" value={<Badge kind={org.data.organization.status === "active" ? "ok" : "neutral"}>{org.data.organization.status}</Badge>} meta={`since ${new Date(org.data.organization.created_at).toLocaleDateString()}`} />
          </div>
        </Card>
      ) : null}

      <Card title="Members" pad0 actions={<span className="cx-muted" style={{ fontSize: 13 }}>{roster.length} member{roster.length === 1 ? "" : "s"}</span>}>
        {members.loading ? <Loading /> : members.error ? <ErrorNote message={members.error} /> : roster.length === 0 ? (
          <div style={{ padding: 16 }}>
            <Empty title="No members yet" hint="Invite your first colleague to this organisation." action={<button className="ofs-btn ofs-btn--primary" onClick={() => setInvite(true)}>Invite member</button>} />
          </div>
        ) : (
          <table className="cx-table">
            <thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Status</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
            <tbody>
              {roster.map((m) => (
                <MemberRow
                  key={m.id}
                  member={m}
                  isSelf={m.id === session?.userId}
                  lastOwner={m.role === "owner" && ownerCount <= 1}
                  onChanged={reload}
                />
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "88ch" }}>
        Invitations set an initial password that you share with the new member; there is no email-delivered
        invitation link yet. An organisation must always keep at least one owner, so the final owner cannot be
        demoted or removed.
      </p>

      {invite ? <InviteDrawer onClose={() => setInvite(false)} onDone={reload} /> : null}
    </>
  );
}

function MemberRow({ member, isSelf, lastOwner, onChanged }: { member: AdminMember; isSelf: boolean; lastOwner: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [role, setRole] = useState<Role>(member.role);
  const [busy, setBusy] = useState(false);

  const saveRole = async () => {
    if (role === member.role) { setEditing(false); return; }
    setBusy(true);
    try {
      await api.updateMemberRole(member.id, role);
      toast.push("ok", `${member.email} is now ${role}`);
      setEditing(false);
      onChanged();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "Could not change role");
      setRole(member.role);
    } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.removeMember(member.id);
      toast.push("ok", `${member.email} removed`);
      onChanged();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "Could not remove member");
      setBusy(false);
    }
  };

  return (
    <tr>
      <td>{member.displayName || <span className="cx-muted">—</span>}</td>
      <td className="cx-muted">{member.email}</td>
      <td>
        {editing ? (
          <select className="ofs-input" style={{ padding: "4px 8px" }} value={role} disabled={busy} onChange={(e) => setRole(e.target.value as Role)}>
            {MANAGE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        ) : (
          <Badge kind={ROLE_BADGE[member.role]}>{member.role}</Badge>
        )}
      </td>
      <td><Badge kind={member.status === "active" ? "ok" : "failed"}>{member.status}</Badge></td>
      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
        {editing ? (
          <>
            <button className="ofs-btn ofs-btn--primary ofs-btn--sm" disabled={busy} onClick={() => void saveRole()}>{busy ? "Saving…" : "Save"}</button>
            <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => { setRole(member.role); setEditing(false); }}>Cancel</button>
          </>
        ) : (
          <>
            <button
              className="ofs-btn ofs-btn--ghost ofs-btn--sm"
              disabled={busy || lastOwner}
              title={lastOwner ? "An organisation must keep at least one owner" : "Change role"}
              onClick={() => setEditing(true)}
            >Change role</button>
            <button
              className="ofs-btn ofs-btn--ghost ofs-btn--sm"
              disabled={busy || lastOwner}
              title={lastOwner ? "The last owner cannot be removed" : isSelf ? "Remove yourself from this organisation" : "Remove member"}
              onClick={() => void remove()}
            >Remove</button>
          </>
        )}
      </td>
    </tr>
  );
}

function InviteDrawer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const ready = emailOk && displayName.trim().length > 0 && password.length >= 12;

  const submit = async () => {
    setBusy(true);
    try {
      await api.inviteMember({ email: email.trim(), displayName: displayName.trim(), role, initialPassword: password });
      toast.push("ok", `${email.trim()} invited as ${role}`);
      onDone();
      onClose();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "Could not invite member");
      setBusy(false);
    }
  };

  return (
    <Drawer title="Invite a member" onClose={onClose}>
      <p className="cx-hint" style={{ marginTop: 0 }}>
        Adds a member to this organisation. If a user with this email already exists on the platform, they are
        linked to this organisation; otherwise a new user is created. You set an initial password to share with
        them securely — out of band, not by email from here.
      </p>
      <Field label="Email">
        <input className="ofs-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@company.com" />
      </Field>
      <Field label="Full name">
        <input className="ofs-input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Jordan Rivera" />
      </Field>
      <Field label="Role" hint={ROLE_HINT[role]}>
        <select className="ofs-input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {MANAGE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </Field>
      <Field label="Initial password" hint="At least 12 characters. Share it securely; the member should change it after first sign-in.">
        <input className="ofs-input" type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="temporary password" autoComplete="off" />
      </Field>
      <div className="cx-row" style={{ gap: 8, marginTop: 12 }}>
        <button className="ofs-btn ofs-btn--primary" disabled={!ready || busy} onClick={() => void submit()}>{busy ? "Inviting…" : "Send invitation"}</button>
        <button className="ofs-btn ofs-btn--ghost" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </Drawer>
  );
}
