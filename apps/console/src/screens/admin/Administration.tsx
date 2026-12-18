import { useState } from "react";
import { api, type AdminMember, type InvitationView, type Role } from "../../api.js";
import { useAsync } from "../../hooks.js";
import { useAuth } from "../../auth.js";
import { PageHead, Card, Tile, Badge, Field, Loading, ErrorNote, Empty, Drawer, useToast } from "../../components/ui.js";
import { shortId } from "../../format.js";

/**
 * Organisation & user administration (M8.5 + OPS-3). A thin, fully-audited
 * exposure of the IAM membership model: an owner or admin manages who belongs
 * to their organisation and what role each member holds. Every list and
 * mutation is tenant-scoped by RLS on the server, so this screen can only ever
 * show and touch the signed-in organisation's own members and invitations.
 *
 * Two ways to bring someone in:
 *  - Invitation link (preferred): issues a single-use, time-limited activation
 *    link the new person uses to set their own password and join. No initial
 *    password is ever shared, and the account activates itself.
 *  - Direct add with an initial password (legacy M8.5): creates the member
 *    immediately with a password you share out of band.
 *
 * The last owner cannot be demoted or removed — the server rejects it — so the
 * console surfaces that as a guarded action rather than pretending it can
 * happen.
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
const INVITE_STATUS_BADGE: Record<InvitationView["status"], string> = {
  pending: "running", accepted: "ok", revoked: "neutral", expired: "failed",
};

export function Administration() {
  const { session } = useAuth();
  const canManage = session?.role === "owner" || session?.role === "admin";
  const org = useAsync(() => api.adminOrganization(), []);
  const members = useAsync(() => api.adminMembers(), []);
  const invitations = useAsync(() => api.adminInvitations(), []);
  const [invite, setInvite] = useState(false);
  const [directAdd, setDirectAdd] = useState(false);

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
  const invites = invitations.data?.invitations ?? [];
  const pendingInvites = invites.filter((i) => i.status === "pending");

  const reloadMembers = () => { members.reload(); };
  const reloadInvites = () => { invitations.reload(); };
  const reloadAll = () => { members.reload(); invitations.reload(); };

  return (
    <>
      <PageHead
        eyebrow="Administration"
        title="Organisation & members"
        sub="Manage who belongs to this organisation and what each member can do. Roles are enforced end-to-end by the platform's access model, and every change here is recorded in the audit trail."
        actions={
          <div className="cx-row" style={{ gap: 8 }}>
            <button className="ofs-btn ofs-btn--ghost" onClick={() => setDirectAdd(true)}>Add with password</button>
            <button className="ofs-btn ofs-btn--primary" onClick={() => setInvite(true)}>Invite member</button>
          </div>
        }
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
                  onChanged={reloadMembers}
                />
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Card
        title="Invitations"
        pad0
        actions={<span className="cx-muted" style={{ fontSize: 13 }}>{pendingInvites.length} pending</span>}
      >
        {invitations.loading ? <Loading /> : invitations.error ? <ErrorNote message={invitations.error} /> : invites.length === 0 ? (
          <div style={{ padding: 16 }}>
            <Empty
              title="No invitations"
              hint="Invite a colleague by activation link — they set their own password and join without you handling a password."
              action={<button className="ofs-btn ofs-btn--primary" onClick={() => setInvite(true)}>Invite member</button>}
            />
          </div>
        ) : (
          <table className="cx-table">
            <thead><tr><th>Invitee</th><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th style={{ textAlign: "right" }}>Actions</th></tr></thead>
            <tbody>
              {invites.map((i) => (
                <InvitationRow key={i.id} invitation={i} onChanged={reloadInvites} />
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <p className="cx-hint" style={{ padding: "10px 2px", margin: 0, maxWidth: "88ch" }}>
        Invitation links are single-use and expire after 7 days. OFFENSOR does not yet send invitation
        or recovery emails itself, so you share the activation link with the new member securely (the
        link is shown once when you create the invitation). An organisation must always keep at least
        one owner, so the final owner cannot be demoted or removed.
      </p>

      {invite ? <InviteDrawer onClose={() => setInvite(false)} onDone={reloadInvites} /> : null}
      {directAdd ? <DirectAddDrawer onClose={() => setDirectAdd(false)} onDone={reloadAll} /> : null}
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

function InvitationRow({ invitation, onChanged }: { invitation: InvitationView; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const revoke = async () => {
    setBusy(true);
    try {
      await api.revokeAdminInvitation(invitation.id);
      toast.push("ok", `Invitation for ${invitation.email} revoked`);
      onChanged();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "Could not revoke invitation");
      setBusy(false);
    }
  };

  const expired = new Date(invitation.expiresAt).getTime() < Date.now();
  const expiresText = invitation.status === "pending"
    ? (expired ? "expired" : new Date(invitation.expiresAt).toLocaleDateString())
    : "—";

  return (
    <tr>
      <td>{invitation.displayName || <span className="cx-muted">—</span>}</td>
      <td className="cx-muted">{invitation.email}</td>
      <td><Badge kind={ROLE_BADGE[invitation.role]}>{invitation.role}</Badge></td>
      <td><Badge kind={INVITE_STATUS_BADGE[invitation.status]}>{invitation.status}</Badge></td>
      <td className="cx-muted">{expiresText}</td>
      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
        {invitation.status === "pending" ? (
          <button className="ofs-btn ofs-btn--ghost ofs-btn--sm" disabled={busy} onClick={() => void revoke()}>
            {busy ? "Revoking…" : "Revoke"}
          </button>
        ) : (
          <span className="cx-muted" style={{ fontSize: 13 }}>
            {invitation.status === "accepted" && invitation.acceptedAt
              ? `joined ${new Date(invitation.acceptedAt).toLocaleDateString()}`
              : "—"}
          </span>
        )}
      </td>
    </tr>
  );
}

function activationUrl(acceptPath: string): string {
  // acceptPath is a hash route like "#/accept?token=...". Build an absolute URL
  // against the console origin so the admin can copy a link that opens directly.
  if (typeof window === "undefined") return acceptPath;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}${acceptPath}`;
}

function InviteDrawer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const ready = emailOk && displayName.trim().length > 0;

  const submit = async () => {
    setBusy(true);
    try {
      const res = await api.createAdminInvitation({ email: email.trim(), displayName: displayName.trim(), role });
      setLink(activationUrl(res.acceptPath));
      toast.push("ok", `Invitation created for ${email.trim()}`);
      onDone();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "Could not create invitation");
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.push("error", "Could not copy — select the link and copy it manually");
    }
  };

  if (link) {
    return (
      <Drawer title="Invitation created" onClose={onClose}>
        <p className="cx-hint" style={{ marginTop: 0 }}>
          Share this activation link with <strong>{email.trim()}</strong> securely. It is shown only
          once, is single-use, and expires in 7 days. They will set their own password and join as{" "}
          <strong>{role}</strong>. OFFENSOR does not email this link yet.
        </p>
        <Field label="Activation link">
          <input className="ofs-input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        </Field>
        <div className="cx-row" style={{ gap: 8, marginTop: 12 }}>
          <button className="ofs-btn ofs-btn--primary" onClick={() => void copy()}>{copied ? "Copied" : "Copy link"}</button>
          <button className="ofs-btn ofs-btn--ghost" onClick={onClose}>Done</button>
        </div>
      </Drawer>
    );
  }

  return (
    <Drawer title="Invite a member" onClose={onClose}>
      <p className="cx-hint" style={{ marginTop: 0 }}>
        Creates a single-use activation link for a new member. They choose their own password and
        activate their own account — you never handle a password. The link is shown once after you
        create the invitation.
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
      <div className="cx-row" style={{ gap: 8, marginTop: 12 }}>
        <button className="ofs-btn ofs-btn--primary" disabled={!ready || busy} onClick={() => void submit()}>{busy ? "Creating…" : "Create invitation"}</button>
        <button className="ofs-btn ofs-btn--ghost" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </Drawer>
  );
}

function DirectAddDrawer({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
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
      toast.push("ok", `${email.trim()} added as ${role}`);
      onDone();
      onClose();
    } catch (e) {
      toast.push("error", e instanceof Error ? e.message : "Could not add member");
      setBusy(false);
    }
  };

  return (
    <Drawer title="Add a member with a password" onClose={onClose}>
      <p className="cx-hint" style={{ marginTop: 0 }}>
        Adds a member immediately with an initial password you set and share out of band. If a user
        with this email already exists on the platform, they are linked to this organisation; otherwise
        a new user is created. Prefer an invitation link where you can — it avoids handling a password.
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
        <button className="ofs-btn ofs-btn--primary" disabled={!ready || busy} onClick={() => void submit()}>{busy ? "Adding…" : "Add member"}</button>
        <button className="ofs-btn ofs-btn--ghost" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </Drawer>
  );
}
