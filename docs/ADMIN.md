# Organization & User Administration

Administration lets an organisation **owner** or **admin** manage who belongs to
their organisation and what each member can do. It is a thin, fully-audited
exposure of the IAM membership model — no new trust boundary, no new data model.

Scope, objectives and acceptance criteria: [`M8.5_SCOPE.md`](M8.5_SCOPE.md).

## Trust model

- **Tenant isolation.** Every administration call runs inside the caller's
  `TenantContext`, so Postgres RLS (`ENABLE` + `FORCE` on `org_memberships`)
  physically restricts the rows to the caller's organisation. An admin cannot
  see, let alone modify, another org's members — attempting to mutate a member
  who is not in the caller's org returns `404`, because RLS hides the row.
- **Authorisation.** Two permissions gate the surface:
  `members:read` (list members, read org profile) and `members:manage` (invite,
  change role, remove). They are granted to `owner` (via `*:*`) and `admin`
  only. `operator`, `analyst` and `viewer` are denied (`403`). Enforcement is
  the existing `authorize()` ABAC engine (default-deny, deny-overrides) against
  a `{ type: "members" }` resource.
- **Last-owner guard.** An organisation must always retain at least one owner.
  Demoting or removing the final owner is rejected with `409 Conflict`, enforced
  in the IAM layer (`updateMemberRole`, `removeMember`) so it holds regardless of
  caller.
- **Audit.** Every mutation appends an audit event — `admin.member.invited`,
  `admin.member.role_changed`, `admin.member.removed` — with the acting
  principal, so administrative actions are reconstructable.

## Roles

The five fixed roles and their administrative reach:

| Role | Can read members | Can manage members |
|---|---|---|
| owner | ✅ | ✅ |
| admin | ✅ | ✅ |
| operator | — | — |
| analyst | — | — |
| viewer | — | — |

Role definitions live in [`packages/iam/src/rbac.ts`](../packages/iam/src/rbac.ts).

## API

All routes require authentication (`401` otherwise) and are tenant-scoped.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/admin/organization` | `members:read` | Read the caller's own organisation profile |
| GET | `/admin/members` | `members:read` | List the caller's organisation's members |
| POST | `/admin/members` | `members:manage` | Invite a member (find-or-create user, add membership) → `201` |
| PATCH | `/admin/members/:userId/role` | `members:manage` | Change a member's role |
| DELETE | `/admin/members/:userId` | `members:manage` | Remove a member from the organisation |

### Invite semantics

`POST /admin/members` takes `{ email, displayName, role, initialPassword }`. If a
global user with that email already exists it is reused (adding a membership in
the caller's org); otherwise the user is created. Inviting someone who is already
a member of the org returns `409 Conflict`. An unknown role or malformed email
returns `400`.

> **Honest boundary:** invitations set an admin-provided initial password; there
> is no email-delivered invitation link or end-user self-service reset yet (that
> needs an email-delivery channel — see BACKLOG "Blocked"). The field is named
> `initialPassword` to make this explicit.

## Where the code lives

- IAM functions: [`packages/iam/src/users.ts`](../packages/iam/src/users.ts)
  (`listMembers`, `inviteMember`, `updateMemberRole`, `removeMember`,
  `findUserByEmail`).
- Permissions: [`packages/iam/src/rbac.ts`](../packages/iam/src/rbac.ts).
- API routes: [`services/api/src/app.ts`](../services/api/src/app.ts).
- Console screen: [`apps/console/src/screens/admin/Administration.tsx`](../apps/console/src/screens/admin/Administration.tsx);
  nav gate (`ADMIN_PRODUCT`) in [`apps/console/src/components/Shell.tsx`](../apps/console/src/components/Shell.tsx).
- Tests: [`packages/iam/test/admin.test.ts`](../packages/iam/test/admin.test.ts),
  [`services/api/test/admin-api.test.ts`](../services/api/test/admin-api.test.ts),
  console gating in [`apps/console/src/console.test.tsx`](../apps/console/src/console.test.tsx);
  live browser verification [`scripts/verify-admin-console.cjs`](../scripts/verify-admin-console.cjs).

## Console

Administration appears in the product switcher **only for owners and admins**;
other roles neither see the entry nor can reach the data (navigating directly to
`#/admin` shows a Restricted panel). The screen reads the live `/admin/*` API —
no mock data — with honest loading, empty and error states, and surfaces the
last-owner guard by disabling the final owner's role-change and remove controls.
