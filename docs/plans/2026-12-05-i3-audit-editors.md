# I3 audits for I3 editors, in org and team scope

**Date:** 2026-12-05
**Issue:** [#630](https://github.com/redcloud-nz/avut/issues/630) (sub-issue of #576; after #633, before #631)
**Branch:** `feat/i3-audit-editors`, worktree `.claude/worktrees/i3-audit-editors` (dev port 3106)
**DB:** none. No schema change, so shared `avut`.
**Written against:** integration @ d69ba8db

I3 audits and audit campaigns (#633) are for system admins only (`i3AuditProcedure` in
`src/trpc/i3-audit-procedure.ts`) and live only in org scope, unlinked. This opens them to I3
editors through a new permission resource, links them from the D4H I3 sidebar and index, and
mirrors the pages into team scope as #611/#612 did for bundles.

**Reference:** a first build on the old `SelfAudit*` model is parked on the local branch
`feat/self-audit-editors` (park commit `4028e2ba`; plan `docs/plans/2026-12-03-self-audit-editors.md`
there). Its commits `6ad56751` (permission), `7860c5a1` (router gates + tests), `c776905f`
(Rubbish bin), `17b31d9b` (team pages), `77cd3581` (scoped links + per-action gates), `4fca556a`
(org entry points) and `e67af89d` (team entry points + help card) do the same job on the old model:
read them with `git show <sha>` for shape, but write against the current `I3Audit*` code. Its
review notes are folded into the tasks below.

## Decisions

1. **New resource** `i3Audit: ["view", "create", "update", "delete", "send"]` in
   `src/lib/permissions.ts`, one resource for both campaigns and audits, granted in full to
   `i3-editor` and `i3-admin` only. `owner`, `admin` and `member` don't get it: like the rest of I3
   (owner holds no `i3Bundle`, `i3Template` or `i3Item`), an owner who works in I3 also holds an I3
   role, and roles combine. (Decided 2026-12-05 with the user, overriding the issue's "and owner".)
2. **No system-admin path.** `src/trpc/i3-audit-procedure.ts` goes; every procedure is a plain
   `organizationProcedure({ i3Audit: [...] })`, without `allowSystemAdmin`. A system admin who isn't
   an I3 editor or admin of the org is refused like anyone else.
3. **Procedure → actions.**
   - `i3AuditCampaigns`:
     - `view`: `getCampaign`, `getNeedsReport`, `getNeedsReportCsv`, `getRequestAnswers`,
       `listAddableMembers`, `listBundles`, `listCampaigns`, `listTeams`
     - `create`: `createCampaign`
     - `update`: `archiveCampaign`, `restoreCampaign`, `removeRequest`, `withdrawRequest`
     - `update` + `send`: `addMembers` (it emails at once on a sent campaign)
     - `send`: `sendCampaign`, `resendRequest`
     - `delete`: `deleteCampaign`, `discardCampaign`
   - `i3Audits`:
     - `view`: `getAudit`, `listAuditDifferences`, `listAudits`, `listCampaignDifferences`
     - `applyFixes`: `{ i3Audit: ["update"], d4hEquipment: ["update"], d4hTask: ["apply"] }` (it
       writes D4H equipment and queues D4H tasks). The caller's personal D4H token stays required
       exactly where it is now.
   - Any procedure the routers have that isn't listed here takes the action its write most resembles;
     say which in the commit.
4. **Rubbish bin.** The `i3AuditCampaign` trash entry gates on `i3Audit: ["delete"]` like every
   other entity. It was the only `"systemAdmin"` entity, so that special case goes from
   `trash-registry.ts`, `trash-router.ts` and `rubbish-nav-gate.tsx`, and
   `src/hooks/use-is-system-admin.ts` goes (its only caller is `rubbish-nav-gate.tsx`). With
   `i3Audit: ["delete"]`, `i3-editor` holds its first `delete`, so `RubbishNavGate` shows I3 editors
   the Admin › Rubbish link for the first time. Intended: they can recover deleted campaigns.
5. **Team filters.** `i3AuditCampaigns.listCampaigns` and `i3Audits.listAudits` take an optional
   `teamId`, filtered in the service. Omitted in org scope (all teams). No effects change needed:
   every invalidation is `list….queryFilter({ organizationId })` (or a router `pathFilter`), which
   TanStack matches partially, so the `{ organizationId, teamId }` keys are covered.
6. **Shared components, scoped links.** The components in
   `src/modules/d4h-i3/components/audit-campaigns/` and `…/audits/`, and the entity links
   `I3AuditLink` and `I3AuditCampaignLink`, build every link with `useScopedRoute()` (as
   `I3BundleLink` does) and serve both scopes. The trash registry's `href` stays org-scoped (the
   Rubbish bin is an org page). Each list takes an optional `teamId`: in team scope it filters the
   query and hides the Team column; the campaign list passes it to the New Campaign dialog, which
   then shows the team as fixed text (no picker), defaults the form's `teamId`, and still reads
   `listTeams` to check the caller's token reaches the team, showing an error line instead of the
   field if not (as #527 does for sessions).
7. **Team pages** mirror the org ones under `/teams/[slug]/d4h-i3/audit-campaigns/…` (list,
   campaign, Differences, Needs, Needs CSV) and `/teams/[slug]/d4h-i3/audits/…` (list, audit),
   shaped like `teams/[slug]/d4h-i3/bundles/…` and `teams/[slug]/d4h-nag/runs/[run_id]/page.tsx`:
   `requireTeam`, unlinked → the module's unlinked handling, `isTeamModuleUsable(settings, "d4h-i3")`,
   and a campaign or audit of another team → `notFound()` (the CSV route too). They read the org
   procedures with the team's org id, checked by org roles.
8. **Each action gated on its own permission**, per `docs/patterns/protect-permission-gating.md`
   and `docs/patterns/detail-page-actions.md` (hidden, not disabled): `useHasPermission` ANDed into
   `campaign-content.tsx`'s existing state flags (delete/discard → `delete`;
   archive/restore/remove/withdraw → `update`; add members and re-add (both call `addMembers`) →
   `update`+`send`; send/resend →
   `send`; New Campaign → `create`) and Apply fixes (campaign Differences and the audit page) → the
   `applyFixes` set. Entry points (sidebars, index pages) gate on `i3Audit: ["view"]`.
9. **Team name links only where they lead somewhere.** `TeamLink` goes to the org admin team page,
   which needs `team: ["view"]` (I3 roles lack it). The lists, campaign card and audit card show the
   team as a link only with `useHasPermission({ team: ["view"] })`, plain text otherwise. `I3BundleLink`
   needs no gate: both roles holding `i3Audit` hold `i3Bundle: ["view"]`.
10. **One help card** `content/help/d4h-i3/audits.mdx` covers all audit and campaign pages in both
    scopes; its `guide` points at `d4h-i3` until a guide page exists (docs issue).
11. **Sidebar/index entries:** "Audit Campaigns" and "Audits", after Templates, in both scopes.

## Tasks

### Review group A — data layer

- [x] **1. Permission resource** — feat(permissions): add the i3Audit resource
  - **Files:** `src/lib/permissions.ts`, `src/lib/permissions.test.ts`,
    `src/lib/schemas/organization-role.ts`.
  - **Do:** decision 1. Add the `i3Audit` statement with a one-line comment and grant it to
    `i3-editor` and `i3-admin`. Add assertions that `owner`, `admin` and `member` lack it and the two
    I3 roles hold it. Extend the `i3-editor`
    (and, if it lists abilities, `i3-admin`) description in `organization-role.ts` to mention audits.
  - **Done when:** `npm run check` passes.

- [x] **2. Router gates and team filters** — feat(d4h-i3): gate I3 audits on the i3Audit permission
  - **Files:** `src/trpc/i3-audit-procedure.ts` (deleted),
    `src/trpc/routers/i3-audit-campaigns-router.ts` (+ `.test.ts`),
    `src/trpc/routers/i3-audits-router.ts` (+ `.test.ts`),
    `src/server/services/i3-audit-campaigns.ts` (+ `.test.ts`), `src/server/services/i3-audits.ts`
    (+ `.test.ts`).
  - **Do:** decisions 2, 3, 5. Update procedure doc comments that say "system admins". Add optional
    `teamId: TeamId.schema` to `listCampaigns` and `listAudits` and pass it to the services
    (`where: { …, teamId }` when given). Tests: repoint the routers' shared system-admin actor to a
    context holding the `i3-editor` role (reading the real role statements, with a comment saying
    that's deliberate), and replace the "refuses anyone not a system admin" cases with permission
    tests following `.claude/rules/testing.md`: an `i3-editor` can call a read and a write in each
    router; `member`, `admin` and a non-member system admin are refused (FORBIDDEN); `applyFixes`
    is refused without `d4hTask: apply`; each list with `teamId` returns only that team's rows. Plus
    a table-driven test per router: each procedure, called with a context holding every `i3Audit`
    action except its mapped one(s) (and, for `applyFixes`, without `d4hEquipment: update` or
    `d4hTask: apply`), is FORBIDDEN, so a wrong mapping fails a test (the mock's `hasPermission` in
    `src/test/trpc-helpers.ts` checks exact actions).
  - **Done when:** `npm run check` passes; the tests above exist and pass.

- [x] **3. Rubbish bin gating** — feat(trash): gate audit campaigns in the bin on i3Audit:delete
  - **Files:** `src/lib/trash-registry.ts`, `src/trpc/routers/trash-router.ts` (+ test),
    `src/modules/org-admin/components/trash/rubbish-nav-gate.tsx`, `src/hooks/use-is-system-admin.ts`
    (deleted if unused), `src/server/services/trash.ts` (+ `trash.test.ts`),
    `content/help/admin/rubbish-bin.mdx`.
  - **Do:** decision 4. `permission: "i3Audit"`; remove `"systemAdmin"` from the union, its branches
    and comments. Fix `trash.ts`'s team-purge comment (#589/#633) and any refusal message that names
    the system admin. Add Audit Campaigns (and I3 bundles, if missing) to the Rubbish bin help card's
    list of record kinds.
  - **Done when:** `npm run check` passes; trash-router tests cover a campaign row listed and
    restored for an `i3-editor` and refused for `admin`.

### Review group B — team pages and scoped links (visual, checkpoint 1)

Team pages come first: `scopedRoute` types both patterns, so task 5a's links need task 4's routes.

- [x] **4. Team pages** `visual` — feat(d4h-i3): add team-scope audit campaign and audit pages
  - **Files:** new under `src/app/(wrapper)/(authenticated)/teams/[slug]/d4h-i3/`:
    `audit-campaigns/page.tsx`, `audit-campaigns/[campaign_id]/page.tsx`,
    `audit-campaigns/[campaign_id]/differences/page.tsx`, `audit-campaigns/[campaign_id]/needs/page.tsx`,
    `audit-campaigns/[campaign_id]/needs/csv/route.ts`, `audits/page.tsx`, `audits/[audit_id]/page.tsx`;
    `src/modules/d4h-i3/components/audit-campaigns/campaign-list.tsx` and
    `src/modules/d4h-i3/components/audits/audit-list.tsx` (the `teamId` prop only);
    `src/components/docs/help-cards.test.ts`.
  - **Do:** decision 7, following `docs/patterns/detail-page-data-fetching.md`, the org pages, and
    `teams/[slug]/d4h-i3/bundles/…` (metadata via `getTeamBySlug`, page via `requireTeam`,
    `notFound()` on another team's record, prefetches as the org pages do). Give both list
    components a `teamId?: TeamId` prop passed to their list query (same input as the prefetch). The
    CSV route isn't wrapped by the layout: it calls `requireTeam(slug)` itself and `notFound()`s when
    the team is unlinked, `!isTeamModuleUsable(...)`, or the campaign's team isn't this team, before
    fetching the CSV; its catch comment notes `requireTeam` redirects an expired session first, so
    a 401 branch is only a fallback. Add the six new team page routes to `OPT_OUT_ROUTES` for now
    (task 7 moves them onto the card). Run `npx next typegen`.
  - **Done when:** `npm run check` passes; pages load for the team (checked at the checkpoint).

- [x] **5a. Scoped links and navigation** `visual` — feat(d4h-i3): build audit campaign and audit links for the current scope
  - **Files:** `src/lib/scoped-routes.ts`; `src/components/entity-links/i3-audit-link.tsx`,
    `i3-audit-campaign-link.tsx`; the breadcrumbs in `campaign-content.tsx`,
    `campaign-differences.tsx`, `campaign-needs.tsx`, `audit-content.tsx`; the `router.push`/links in
    `create-campaign-dialog.tsx`, `delete-campaign-dialog.tsx`, `discard-campaign-dialog.tsx`,
    `campaign-member-dialog.tsx`; the CSV link in `campaign-needs.tsx`.
  - **Do:** decision 6's links. Widen `OrgPattern`/`TeamPattern` in `scoped-routes.ts` to
    `AppRoutes | AppRouteHandlerRoutes` (as parked commit `77cd3581` did) so the Needs CSV route
    handler types. Every `route("/orgs/[slug]/d4h-i3/audit…")` in the module becomes
    `useScopedRoute()` with both patterns.
  - **Done when:** `npm run check` passes; org pages navigate as before.

- [x] **5b. Team-aware lists and the fixed-team create dialog** `visual` — feat(d4h-i3): fix the team in team-scope audit lists and the New Campaign dialog
  - **Files:** `campaign-list.tsx`, `audit-list.tsx`, `create-campaign-dialog.tsx`.
  - **Do:** decision 6's lists: with `teamId` set, hide the Team column; the campaign list passes
    `teamId` to the create dialog, which takes the fixed team, following
    `docs/patterns/mutation-dialog.md`.
  - **Done when:** `npm run check` passes; the team lists show only the team's rows (checkpoint 1).

### Review group C — permission gates and entry points (visual, checkpoint 2)

- [x] **5c. Per-action gates and link gating** `visual` — feat(d4h-i3): gate each audit action on its own permission
  - **Files:** `campaign-content.tsx`, `campaign-differences.tsx`, `campaign-list.tsx`,
    `audit-content.tsx`, `audit-differences.tsx`, `audit-list.tsx`, and any other module component
    rendering `TeamLink`.
  - **Do:** decisions 8 and 9.
  - **Done when:** `npm run check` passes; a holder of every permission sees every action as before.

- [x] **6. Org entry points** `visual` — feat(d4h-i3): add org entry points for audits and audit campaigns
  - **Files:** the org `audit-campaigns` and `audits` pages and CSV route (comments only),
    `src/modules/d4h-i3/components/sidebar-menu.tsx`,
    `src/app/(wrapper)/(authenticated)/orgs/[slug]/d4h-i3/page.tsx`, `content/help/d4h-i3.mdx`.
  - **Do:** replace every "Unlinked and for system admins only" comment (and the CSV route's
    "FORBIDDEN (not a system admin)" line) with the real gate. Add "Audit Campaigns" and "Audits"
    `NavSubItem`s and index `Item`s behind `<Protect permissions={{ i3Audit: ["view"] }}>`, after
    Templates, matching the neighbours. Descriptions: Audit Campaigns "Ask members to check the kit
    they hold, then fix D4H and see what's needed"; Audits "Every submitted audit, and its
    differences from D4H". In `d4h-i3.mdx`, add bullets for the new index items and extend the I3
    Editor line.
  - **Done when:** `npm run check` passes.

- [x] **7. Team entry points and help card** `visual` — feat(d4h-i3): add team entry points and help card for audits
  - **Files:** `src/modules/d4h-i3/components/team-sidebar-menu.tsx`,
    `src/app/(wrapper)/(authenticated)/teams/[slug]/d4h-i3/page.tsx`, new
    `content/help/d4h-i3/audits.mdx`, `src/components/docs/help-cards.test.ts`.
  - **Do:** the same two entries behind `<Protect permissions={{ i3Audit: ["view"] }}>` in the team
    sidebar and team I3 index. Write the card (decision 10; ~150 words, per `content/README.md`):
    what a campaign is, Draft → Send → members answer by email link, Differences to apply fixes to
    D4H, Needs for what to buy (CSV), Archive, and the Audits list. List all twelve page routes
    (six org, six team); remove them and the "Audits and audit campaigns" comment from
    `OPT_OUT_ROUTES`, keeping the `templates` lines under the "I3 pages outside …" comment. Run
    `npx content-collections build`.
  - **Done when:** `npm run check` passes, including `help-cards.test.ts`.

## Docs impact

I3 audits open to I3 editors/admins in org and team scope: new guide `d4h-i3/audits` (+ campaign list, campaign, Differences, Needs and audit screenshots; repoint the card's `guide`), and update the role rows in `admin/index`, the role bullets in `d4h-i3/index`, and "What it holds" and who sees it (I3 editors now do) in `admin/rubbish-bin`.

## Out of scope

- #631 and anything after it in #576.
- Whether `i3-editor` keeps `organization: ["view"]`, and giving both I3 roles `team: ["view"]` (#528; noted there 2026-12-05).
- Splitting audit actions across roles (all three roles hold every action).

## Parked

- #645: Trim the D4H I3 help card (`content/help/d4h-i3.mdx`) under the 250-word limit: about 305 words,
  and already over before this branch. Older bullets, such as Templates, need cutting.

## Review notes

- (task 2) `i3-audit-campaigns-router.test.ts` table test: for a procedure needing several actions (`addMembers`: `update` + `send`), run one refusal case per needed action, removing only that one, so dropping `send` from the gate fails a test.
- (task 2) Both router tests: add the reverse case. Each procedure called with exactly `{ i3Audit: needs }` (plus the D4H pair for `applyFixes`) must not reject with FORBIDDEN (NOT_FOUND/PRECONDITION_FAILED from made-up ids is fine), so an over-gated procedure fails a test.
- (task 2) After the refusal loops for `sendCampaign`/`resendRequest`, assert `sendEmail` wasn't called, as the old per-procedure tests did.
- (task 3) `content/help/admin/rubbish-bin.mdx`: rewrap the edited paragraph (lines 9–10) to match its neighbours.
- (task 5b) `create-campaign-dialog.tsx`: wrap the unreachable-team `FieldError` in `<Field><FieldTitle>Team</FieldTitle>…</Field>` so it reads as the Team field's state.
- (task 6) `content/help/d4h-i3.mdx`: the card is over the 250-word limit in `content/README.md`. Merge the two new bullets into one short one ("**Audit Campaigns** ask members to check the kit they hold; **Audits** lists what they submitted."), which also drops the wrong on-screen names "Differences" and "Needs".
- (task 7) `content/help/d4h-i3/audits.mdx`: add that members added after sending are emailed straight away, and say once that campaigns need your own D4H token (New Campaign as well as applying fixes).
