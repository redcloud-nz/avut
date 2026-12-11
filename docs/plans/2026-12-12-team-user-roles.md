# Team admin: manage roles from the team's Users page

**Date:** 2026-12-12
**Issue:** [#664](https://github.com/redcloud-nz/avut/issues/664)
**Branch:** `feat/team-user-roles`, worktree `.claude/worktrees/team-user-roles`
**DB:** no migration; shared `avut`
**Written against:** integration @ 8e932d32

Set organisation roles from a team's Users page (`/teams/[slug]/admin/users`): when inviting,
when granting access, and on each existing user's row.

## Decisions

- **Invite to an address already in the organisation:** they're granted access and their roles
  are **left as they are**. The success toast says so and points to the row's role editor. The
  Member default must never quietly replace an admin's or assessor's roles.
- **Granting access:** once a user is picked, the grant section shows the role checkboxes
  pre-filled with that user's current roles. **Grant Access** saves the grant, and the roles too
  if they were changed.
- **Existing users:** a **pencil** beside each row's revoke (trash) button opens an
  **Update User Roles** dialog, the same editor as the org user page. Not a ⋮ menu.
- **All organisation roles** can be set (not `owner`, which stays `makeOwner`/`removeOwner`),
  with module roles gated on the module being enabled, as `InvitationRoleFields`/`RoleFields`
  already do. Every control is gated on `member: ["update"]`, which only owners and admins hold.
- **One role-setting path.** `organizations.setOrganizationMemberRole`'s body moves into a domain
  service, which both it and `grantTeamAccess` call, so the owner-preserving and non-empty rules
  live in one place. The row editor calls `setOrganizationMemberRole` itself (it's an org
  procedure with `member: ["update"]`, so team scope can call it with the org's id).
- **The row pencil is team admin only.** `Teams_TeamUsers_List` is used only by team admin; org
  admin's team page has its own `AdminModule_Team_Users_Section`, whose rows already link to the
  org user page and its role editor, so it's left alone.
- **Resending keeps the invitation's roles.** `sendTeamInvitation` hard-codes `member` today.
  Better Auth's unexpired resend only bumps `expiresAt` (roles untouched, but `role` is still
  validated); the expired path creates a new invitation and today resets it to Member — that's
  the real fix.
- **Grant + role change are two logged transactions,** not one. Roles are validated before the
  grant, but a failure after the grant leaves the grant in place; accepted.

## Tasks

### Review group A — data layer

- [x] **1. Roles on team user rows** (feat(team-users): carry organisation roles on team user rows)
  - **Files:** `src/lib/schemas/team-user.ts`, `src/server/services/team-users.ts`,
    `src/server/services/team-users.test.ts`
  - **Do:** Add `roles: OrganizationRole[]` and `isOwner: boolean` to both
    `TeamUserData.teamGrantSchema` and `TeamUserData.grantableUserSchema`. Fill them from the
    `OrganizationUser.role` string (`grantableUserSchema` is a `pick`, so `.extend` it):
    `roles` = `OrganizationRole.formDefaults(role)` (drops
    `owner` and covered roles, the shape `RoleFields` edits), `isOwner` = `hasOwnerRole(role)`.
    `listGrantableUsers` already reads the member rows; add `role` to its select. `listForTeam`
    reads member rows only for those with a `personId`; widen that query to every granted user
    (keep `personId` in the select for `onRoster`). Follow `src/server/services/CLAUDE.md`.
  - **Done when:** service tests cover `roles`/`isOwner` for a plain member, a multi-role member
    and an owner, in both lists; `npm run check` passes.

- [x] **2. One role-setting service; roles on grant** (feat(team-users): set organisation roles when granting team access)
  - **Files:** new `src/server/services/organization-members.ts` (+ `.test.ts`),
    `src/trpc/routers/organizations-router.ts`, `src/trpc/routers/team-users-router.ts`,
    `src/trpc/routers/team-users-router.test.ts`, `src/client/team-users-effects.ts`,
    `src/client/organizations-effects.ts`
  - **Do:** Move `setOrganizationMemberRole`'s body (find membership; non-empty unless owner;
    keep `owner`; `$transaction([update, ctx.logEvent(...)])`; then
    `revalidateOrganizationUser`, which is safe to call from a service) into
    `OrganizationMembers.setRoles(ctx, userId, roles)`, throwing `NotFoundError` /
    `ValidationError` (`src/lib/errors.ts`, mapped by `mapDomainErrors`) with the current
    messages ("That user is not a member of this organisation." / "Choose at least one role."),
    per `src/server/services/CLAUDE.md`. The router delegates, keeps its output and
    `allowSystemAdmin: true`. Tests mock `@/server/cache/organization-user-revalidate` (add the
    mock to `team-users-router.test.ts` and the new service test).
    `teamUsers.grantTeamAccess` takes optional `roles: OrganizationRole.roleSetSchema`. With
    roles, validate them against the membership **before** granting (so a refused role change
    grants nothing), grant, then call `setRoles` only if they differ, as a set, from
    `OrganizationRole.formDefaults(stored)` (not `parseStored`, so a stored covered role like
    `admin,member` doesn't read as a change). Without roles, unchanged.
    Effects: `grantTeamAccess` with roles also invalidates what `setOrganizationMemberRole`
    invalidates. `setOrganizationMemberRole` also invalidates `teamUsers.listTeamUsers` and
    `teamUsers.listGrantableUsers` for the organisation (filter by `organizationId` alone, any
    team), plus `getMyRoles` and `skillCheckSessions.listEligibleAssessors` as
    `memberRoleGrantEffects` does (an admin can now edit their own roles from a team row).
    `makeOwner`, `removeOwner`, `grantMemberRole` and `revokeMemberRole` also invalidate the two
    `teamUsers` lists, since rows now carry roles. The Add dialog's grant mutation invalidates
    `listGrantableUsers` in `onError` too (a failure after the grant leaves it made).
  - **Done when:** service tests (existing `setOrganizationMemberRole` router tests still pass,
    or move to the service); router tests: grant without roles, grant with unchanged roles (no
    role write, no extra log), grant with changed roles (role written and logged), grant with an
    empty set for a non-owner (refused, no grant), a stored covered role (`admin,member`) sent
    back as its form defaults (no write); `npm run check` passes.

- [x] **3. Roles on team invitations** (feat(invitations): invite to a team with chosen organisation roles)
  - **Files:** `src/trpc/routers/invitations-router.ts`, `src/trpc/routers/invitations-router.test.ts`,
    `src/modules/team-admin/components/add-to-team.tsx` (call site only)
  - **Do:** `createTeamInvitation` takes `roles: OrganizationRole.assignmentSchema` and invites
    with them (Better Auth still checks the caller's `invitation: ["create"]`). The log
    description says `as <OrganizationRole.serialize(roles)>`. The existing-member branch
    ignores `roles` (Decisions). `sendTeamInvitation` takes `OrganizationRole[]`;
    `resendTeamInvitation` passes `OrganizationRole.parseStored(invitation.role)` on both paths
    (the expired path is the one that matters; its log says "…again, as X, replacing…"). Update
    the docblocks that say "with the `member` role" / "as a `member`". Pass `roles: ["member"]`
    from `add-to-team.tsx`'s invite call so it typechecks until task 6.
  - **Done when:** router tests: invite with module roles passes them to `createInvitation` and
    logs them; existing member is granted and roles untouched; the expired resend creates the
    new invitation with the original roles (unexpired: assert what's passed); `npm run check`
    passes.

### Review group B — UI (visual checkpoint at the end)

- [x] **4. Shared Update User Roles dialog** `mechanical` (feat(organization-roles): extract a shared Update User Roles dialog)
  - **Files:** new `src/components/organization-roles/update-member-roles.tsx`,
    `src/modules/org-admin/components/users/update-user.tsx`
  - **Do:** Extract the dialog content of `AdminModule_UpdateUser_Dialog` into a controlled
    `OrganizationRoles_UpdateMemberRoles_Dialog` (`open`/`onOpenChange`, `returnFocusRef`, and
    the member as `{ userId, name, roles, isOwner }`), per `docs/patterns/mutation-dialog.md`.
    It resets the form on open, uses `memberRolesSchema(isOwner)`, `RoleFields`, and
    `setOrganizationMemberRole`. `update-user.tsx` keeps its pencil trigger and `?action=update`
    param and renders the shared dialog (mapping `AuthOrganizationMember` with
    `OrganizationRole.formDefaults`/`hasOwnerRole`). No behaviour change on the org user page.
  - **Done when:** org Admin → Users → a user → pencil still edits roles; `npm run check` passes.

- [x] **5. Pencil on each team user row** `visual` (feat(team-users): edit a team user's organisation roles from their row)
  - **Files:** `src/components/teams/team-users-list.tsx`, its test if it has one
  - **Do:** Beside the revoke button on each Users row, a pencil (`ObjectIcons.Edit` or whatever
    `RecordCardEditButton` uses; `aria-label="Edit roles for <name>"`) inside the same
    `<Protect permissions={{ member: ["update"] }}>`. It opens the task 4 dialog through
    `?action=update-roles&userId=…`, alongside the existing `revoke-access` handling (add the
    literal to the `parseAsStringLiteral` list; push on open, replace on close). Return focus to
    the title, as revoke does. Only team admin renders this list.
  - **Done when:** the pencil edits a user's roles from `/teams/[slug]/admin/users`, and
    reopening it shows the new roles; `npm run check` passes.

- [x] **6. Roles in the Add dialog, and the help card** `visual` (feat(team-users): choose organisation roles in the Add to Team dialog)
  - **Files:** `src/modules/team-admin/components/add-to-team.tsx`, `content/help/team-admin.mdx`
  - **Do:** Follow `docs/patterns/mutation-dialog.md`. Each section becomes a react-hook-form
    form wrapped in `FormProvider`.
    - **Grant:** once a user is picked, show `InvitationRoleFields`-style `RoleFields` (with
      `isOwner` from the picked user) reset to that user's `roles`. Submit passes `roles` only if
      the form is dirty. Hide the role fields until someone is picked.
    - **Invite:** `InvitationRoleFields` under the email, default `["member"]`, validated with
      `invitationRolesSchema` (email stays as today, or moves into the form schema). Submit
      passes `roles`. When the result is `granted` and the chosen roles weren't just Member, the
      toast adds that their roles weren't changed and can be edited with the pencil on their row.
      Update the field description ("They join … as a member" → with the roles chosen).
    - The dialog likely needs `size="lg"`; settle the layout (two role pickers in one dialog) at
      the visual checkpoint.
    - Help card: describe the roles on Add (both sections, and that an address already in the
      organisation keeps its roles), and the pencil on a row; fix "invited to join it as a
      member". The card is already ~308 words against a 250 cap (`content/README.md`), so trim
      elsewhere to make room. If the task grows at the checkpoint, the help card can be its own
      commit at the end of the group.
  - **Done when:** inviting with Skills Assessor creates an invitation with that role; granting
    with changed roles changes them; granting without touching roles doesn't; help test passes;
    `npm run check` passes.

## Docs impact

Team admin's Users page can set organisation roles (Add dialog's grant and invite sections, and
a pencil on each row): `content/docs/getting-started/team-spaces` (#team-admin); screenshots of
the Add dialog and the Users list would change.

## Out of scope

- Limiting the roles offered to what the caller can grant (`roleGrant`); only owners and admins
  reach these controls today.
- Making or removing owners from team admin.
- Showing roles as a column on the Users list.

## Parked

## Review notes

- [x] (task 2, fixed in task 6) `add-to-team.tsx` grant `onError` invalidates only `listGrantableUsers`; a grant that
      succeeded before a failed `setRoles` also leaves `listTeamUsers` (and the rest of
      `grantCaches`) stale. Invalidate `teamUsersEffects.grantTeamAccess`'s set there too.
- [x] (task 4) `update-user.tsx`: pass `aria-expanded={action === "update"}` (and
      `aria-haspopup="dialog"`) to `RecordCardEditButton`, restoring its hotkey guard so ⌥E while
      open doesn't push a second `?action=update`.
- [x] (task 3) Rewrap `resendTeamInvitation`'s docblock in `invitations-router.ts`; one line runs
      far past the others.
