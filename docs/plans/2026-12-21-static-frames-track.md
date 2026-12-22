# Static frames: module page conversions and Partial Prefetching

**Date:** 2026-12-21
**Branch:** `track/static-frames` (worktree `.claude/worktrees/static-frames`, dev port 3102)
**DB:** shared `avut`; no migration
**Written against:** integration @ 7d4c52b8
**Issues:** #595, #596, #597, #598, #599, #600, then #487. Tracking issue #593 (close it when this merges). Pattern from #594 (PR #691).
**Review depth:** Thorough. Tasks 1, 11, 13, 15, 16, 18 and 19 move module and access gates out of blocking layouts (the Skill Track gate, notes, playground, user notes, `requireSystemAdmin`, `requireTeam`, the team module gates).

Converts every remaining signed-in page to **frame plus loader**, following
[`docs/patterns/detail-page-data-fetching.md`](../patterns/detail-page-data-fetching.md) →
`page.tsx`: frame plus loader. Then it makes the team and system layouts non-blocking and turns on
Partial Prefetching. One track, one PR. Each issue's work is in its own commits, and the first commit
of each issue carries `Fixes #n` (the PR body lists them all too, since a squash merge may drop commit
bodies). The branch merges `origin/integration` in after each issue.

## Decisions

- **One plan for the whole track.** Each issue is a long item, but they share one pattern, so one
  plan and one approval cover them all. Review groups follow the issues (#487 has two).
- **The rules every conversion follows** are in the pattern doc, not repeated per task: the frame
  awaits nothing; the fallback is shaped like the page (`SaratogaDetail_Skeleton`,
  `SaratogaList_Skeleton` with a static `title`, `IndexListSkeleton`, never a spinner); ids come from
  `<Model>Id.parse(…) ?? notFound()`; the loader awaits the primary record with `fetchQuery` and
  `prefetch`es the rest; gated secondary data goes in `ClientSuspense` and isn't prefetched; the
  loader ends in `HydrateClient`; `DynamicMarker` goes in a frame with no request-time part of its
  own; `DrilldownTransition` stays outside `Std.Page`. Org-scope and user/system pages export
  `instant = true`. **Team pages don't until Task 20.** Each one carries the same "not yet" comment
  as the #594 team pages, and Task 20 removes it.
- **D4H data is never `fetchQuery`'d.** `fetchQuery` maps only NOT_FOUND/FORBIDDEN/UNAUTHORIZED
  (`src/trpc/trpc-error-interrupts.ts`) and rethrows the rest, so a `d4hApi.*` call without a token
  (`PRECONDITION_FAILED`) would become production's redacted generic error instead of today's
  no-token message. D4H loaders `prefetch` `d4hApi` data (the client's `describeError` shows the
  error) and `fetchQuery` only AVUT records. The same goes for any I3 page whose primary data comes
  from D4H. `generateMetadata` keeps catching `PRECONDITION_FAILED` as it does today.
- **Module gates become siblings,** like `orgs/[slug]/d4h/layout.tsx` (`OrganizationModuleGate`): a
  wrapping client gate calls `useOrganization()`/`useTeam()` and suspends above every page, which
  hides the frame. A sibling gate needs each page to check the module on the server first, so the
  loader returns `null` (and `generateMetadata` returns `{}`) when the module is off, as the D4H, I3,
  Nag and Skill Package Builder pages already do.
- **Blocking layouts move their awaits** into the pages' loaders or a `<Suspense>` hole that wraps
  the content they guard, so the gate still runs before any guarded data is prefetched or shown,
  and a failure ends in the same `notFound()`/redirect. The procedures stay the real check
  ([`route-access-control.md`](../patterns/route-access-control.md)). Where a router doesn't check
  the module itself (both notes routers), the gate must wrap all of the content, list pane
  included.
- **Team pages keep `await requireTeam(slug)` as the loader's first await,** before any prefetch.
  Once the team layout stops blocking (Task 18), those calls are what keep a non-grantee's page
  content from rendering, unlike the org loaders, which need no check. The pattern doc says so.
- **A team page's not-found moves inside the frame.** Today `notFound()` in the team layout is caught
  above the team segment (`src/app/not-found.tsx`, frameless). After Task 18 the team frame paints
  and `teams/[slug]/not-found.tsx` shows inside it, as in org scope. That's the new expected
  response for a bad slug or a missing grant.
- **The org dashboard (`orgs/[slug]/page.tsx`) isn't in any module issue.** It goes in #487
  (Task 17), since Partial Prefetching needs every signed-in page converted.
- **User notes (`/user/notes/…`) go with #600,** following Task 11's Hermes shape.
- **Hermes keeps its crossfade (decided 2026-12-22).** Switching notes holds the old note and
  crossfades straight to the new one, so the note and note-history pages get no `<Suspense>` of
  their own and no `instant` (a comment says why). Only the notes layout has a boundary: its
  two-pane skeleton covers the first load. A missing note shows its message in the detail pane
  through a notes `not-found.tsx`, not the org 404.
- **Insight validation stays `manual-warning`** (`next.config.ts`
  `experimental.instantInsights.validationLevel`). Only segments that export `instant` are
  validated. The public routes are checked by hand in Task 21, and lifting the override is parked
  as a follow-up.
- **Visual checkpoints:** a browser self-check at the end of every group (each converted page
  renders, with no dev-overlay errors and no instant-navigation insight). The user looks twice:
  after #600 (all conversions) and at the end (team scope and navigation).

## Tasks

### Group 1: #595 Skill Track

- [x] **Task 1: Org Skill Track gate becomes a sibling** (refactor(skill-track): module gate renders beside the pages)
  - **Files:** `orgs/[slug]/skill-track/layout.tsx`; every `orgs/[slug]/skill-track/**/page.tsx`
    (19), checking the module only.
  - **Do:** make the layout render `children` plus an `OrganizationModuleGate` sibling, like
    `d4h/layout.tsx`, and drop its comment about step 3. Give each page's server side the
    `isOrganizationModuleUsable(slug, "skill-track")` check the D4H pages have: the page renders
    `null` when it's off, and `generateMetadata` returns `{}`. Don't convert the pages yet.
  - **Done when:** with Skill Track off for an org, its pages show the gate's message and prefetch
    nothing; with it on, nothing changes; `npm run check` passes. Commit `Fixes #595`.
- [x] **Task 2: Skill Track lists and record pages, org and team** (refactor(skill-track): lists and record pages render a static frame) · `visual` · `mechanical`
  - **Files:** under `orgs/[slug]/skill-track/` and `teams/[slug]/skill-track/`: `assessors` (org
    only), `checks`, `packages`, `packages/[package_id]`, `packages/[package_id]/groups/[group_id]`,
    `skills`, `skills/[skill_id]`, `sessions` (the list), each `page.tsx` (15 pages).
  - **Do:** convert each to frame plus loader. Lists use `SaratogaList_Skeleton` with the list's
    title. Detail pages use `SaratogaDetail_Skeleton` and `fetchQuery` the record their
    `generateMetadata` already fetches. Keep Task 1's module check in the org loaders, and
    `requireTeam` first in the team loaders.
  - **Done when:** every listed page has a synchronous frame and a loader; org pages export
    `instant = true`; `npm run check` passes.
- [x] **Task 3: Skill Track session pages, org and team** (refactor(skill-track): session pages render a static frame) · `visual`
  - **Files:** `sessions/[session_id]/` `page.tsx`, `by-person`, `by-skill`, `checks`, `history`,
    `review` in both scopes (12 pages).
  - **Do:** as Task 2. The by-person and by-skill pages keep the data-dependent `Std.Page` layout
    from the pattern doc. The review page's coverage cards load in the browser if they're gated,
    unless they fall under the pattern doc's exceptions.
  - **Done when:** as Task 2.
- [x] **Task 4: Skill Track index and reports, org and team; retire `loading.tsx`** (refactor(skill-track): index and report pages render a static frame; retire loading.tsx) · `visual`
  - **Files:** `skill-track/page.tsx`, `reports/page.tsx`, `reports/{matrix,person,skill,team}/page.tsx`
    in both scopes (12 pages). Delete `orgs/[slug]/skill-track/loading.tsx` and
    `teams/[slug]/skill-track/loading.tsx`.
  - **Do:** the indexes keep `Std.IndexPage` and its title in the frame, with the links (which need
    the slug) in a hole behind `IndexListSkeleton`, as `admin/page.tsx`. The team index and team
    reports index gain the `await requireTeam(slug)` they lack today. The reports follow the
    pattern doc's _reports and matrices_ variant: `SaratogaList_Skeleton` with the report's title,
    and the static trail as a `breadcrumbs` prop.
  - **Done when:** no unconverted page left under either `skill-track/`; `npm run check` passes.
- _End of group 1: group review, then browser self-check (christchurch-cdem; team pages on nzrt10)._

### Group 2: #596 D4H

- [x] **Task 5: D4H org pages; retire `loading.tsx`** (refactor(d4h): org D4H pages render a static frame; retire loading.tsx) · `visual`
  - **Files:** `orgs/[slug]/d4h/` `page.tsx`, `brands`, `brands/[brand_id]`, `categories`,
    `categories/[category_id]`, `models/[model_id]`, `tasks`, `teams`, `types/[type_id]` (9 pages).
    Delete `orgs/[slug]/d4h/loading.tsx`.
  - **Do:** as Task 2, under the D4H rule (Decisions): `d4hApi` data is prefetched, never
    `fetchQuery`'d. `teams/page.tsx`'s role-gated `listTeams` is a column of the one list, so it
    keeps its fetch, with a comment saying why.
  - **Done when:** as Task 4, checked in `demo` against the fake D4H server, and in an org with no
    D4H token (the no-token message still shows). Commit `Fixes #596`.
- [x] **Task 6: D4H team pages; retire `loading.tsx`** (refactor(d4h): team D4H pages render a static frame; retire loading.tsx) · `visual`
  - **Files:** `teams/[slug]/d4h/` `page.tsx`, `brands`, `brands/[brand_id]`, `categories`,
    `categories/[category_id]`, `items/[item_id]`, `members`, `members/[member_id]`,
    `members/[member_id]/items/[item_id]`, `models/[model_id]`, `tasks`, `types/[type_id]`
    (12 pages), and `teams/[slug]/d4h/_components/equipment-item-page.tsx` (both items pages render
    through it). Delete `teams/[slug]/d4h/loading.tsx`.
  - **Do:** as Task 5. Keep each page's `requireTeam`, `team.d4h` and module checks.
  - **Done when:** as Task 4. Linked-team pages can't be opened with the test account, so check what
    `demo` allows and list the rest for the user.
- _End of group 2: group review, self-check._

### Group 3: #597 D4H I3

- [x] **Task 7: I3 index, bundles, templates and issued types, org and team** (refactor(d4h-i3): index, bundle, template and issued-type pages render a static frame) · `visual`
  - **Files:** `d4h-i3/page.tsx`, `bundles`, `bundles/[bundle_id]`, `templates`,
    `templates/[template_id]` in both scopes; team-only `bundles/[bundle_id]/compare`,
    `bundles/[bundle_id]/compare/members/[member_id]`, `issued-types`, `issued-types/[type_id]`
    (14 pages).
  - **Do:** as Tasks 2 and 4, under the D4H rule. The bundle matrix uses the _reports and matrices_
    variant and builds its own trail.
  - **Done when:** as Task 2. Commit `Fixes #597`.
- [x] **Task 8: I3 audits and audit campaigns, org and team** (refactor(d4h-i3): audit and audit-campaign pages render a static frame) · `visual`
  - **Files:** `audits`, `audits/[audit_id]`, `audits/drafts/[instance_id]`, `audit-campaigns`,
    `audit-campaigns/[campaign_id]`, `…/differences`, `…/needs`, `…/members/[request_id]` in both
    scopes (16 pages).
  - **Do:** as Task 7.
  - **Done when:** as Task 2.
- [x] **Task 9: I3 forms, org and team; retire `loading.tsx`** (refactor(d4h-i3): form pages render a static frame; retire loading.tsx) · `visual`
  - **Files:** `forms/issue-items`, `forms/issue-items/[instance_id]`, `forms/return-items`,
    `forms/return-items/[instance_id]` in both scopes (8 pages). Delete both `d4h-i3/loading.tsx`.
  - **Do:** as Task 7.
  - **Done when:** as Task 4.
- _End of group 3: group review, self-check._

### Group 4: #598 Skill Package Builder

- [x] **Task 10: Skill Package Builder pages; retire `loading.tsx`** · `visual` · `mechanical`
  - **Files:** `orgs/[slug]/skill-package-builder/` `page.tsx`, `packages/[package_id]`,
    `…/contents`, `…/history`, `…/groups/[group_id]`, `…/groups/[group_id]/history`,
    `…/skills/[skill_id]`, `…/skills/[skill_id]/history` (8 pages). Delete its `loading.tsx`.
  - **Do:** as Task 2. History pages use `SaratogaList_Skeleton` titled "… History".
  - **Done when:** as Task 4, checked in `demo` as the skills admin (the module is off in
    christchurch-cdem). Commit `Fixes #598`.
- _End of group 4: group review, self-check._

### Group 5: #599 Notes, D4H Nag, D4H Today, playground

- [x] **Task 11: Notes (Hermes)** · `visual`
  - **Files:** `orgs/[slug]/notes/layout.tsx`, `notes/page.tsx`, `notes/[note_id]/page.tsx`,
    `notes/[note_id]/history/page.tsx`; Hermes pane skeletons in `src/components/blocks/` or
    `src/components/notes/`.
  - **Do:** the layout stops awaiting. Its `requireOrganization` and module check move into a
    `<Suspense>` hole that wraps all of `Hermes.Root`, list pane included, with a fallback shaped
    like both panes. The notes router doesn't check the module, so nothing may prefetch `listNotes`
    before the gate passes. The detail pane's own loader follows the pattern. No `Std.Page`.
  - **Done when:** the notes routes paint both panes' skeletons at once, with no instant insight;
    with Notes off, nothing is prefetched; `npm run check` passes. Commit `Fixes #599`.
- [x] **Task 12: D4H Nag and D4H Today; retire `loading.tsx`** · `visual`
  - **Files:** `orgs/[slug]/d4h-nag/` `page.tsx`, `opt-outs`, `rules/[rule_id]`, `runs/[run_id]`;
    `teams/[slug]/d4h-nag/` `page.tsx`, `rules/[rule_id]`, `runs/[run_id]`;
    `orgs/[slug]/d4h-today/page.tsx` (8 pages). Delete `teams/[slug]/d4h-nag/loading.tsx`.
  - **Do:** as Task 5 (D4H rule).
  - **Done when:** as Task 4.
- [x] **Task 13: Playground; retire `loading.tsx`** · `visual`
  - **Files:** `orgs/[slug]/playground/` `layout.tsx`, `page.tsx`, `bottom-sheet`, `person-picker`,
    `select`. Delete `orgs/[slug]/playground/loading.tsx`.
  - **Do:** the layout's `playgroundFlag()` check moves into each page's loader (or a hole around
    the content), still ending in `notFound()` when the flag is off. Then convert the pages; no
    trail (pattern doc).
  - **Done when:** as Task 4; with the flag off, every playground URL is still a 404.
- _End of group 5: group review, self-check._

### Group 6: #600 User and system pages

- [x] **Task 14: User pages; retire `loading.tsx`** (refactor(user): user dashboard and settings pages render a static frame) · `visual`
  - **Files:** `user/page.tsx`, `settings/account`, `settings/preferences`, `settings/d4h`,
    `settings/d4h/access-tokens/[token_id]`, `settings/organizations`,
    `settings/organizations/[organization_id]` (7 pages). Delete `user/loading.tsx` once Task 15 is
    done too.
  - **Do:** as Task 2 (D4H rule for the access-token page).
  - **Done when:** as Task 2. Commit `Fixes #600`.
- [x] **Task 15: User notes** (refactor(user-notes): personal notes render a static frame; retire user/loading.tsx) · `visual`
  - **Files:** `user/notes/layout.tsx`, `notes/page.tsx`, `notes/[note_id]`, `notes/[note_id]/history`;
    delete `user/loading.tsx`.
  - **Do:** as Task 11. The layout's `requireSession` + `resolveUserModuleFlags` check moves into the
    hole that wraps `Hermes.Root` (the user notes router doesn't check the flag either).
  - **Done when:** as Task 11.
- [x] **Task 16: System pages and the system-admin gate; retire `loading.tsx`** (refactor(system-admin): pages render a static frame; the page-level check is the gate) · `visual`
  - **Files:** delete `system/admin/layout.tsx`; `system/admin/page.tsx`, `groups`,
    `groups/[groupId]`, `organizations`, `organizations/[organizationId]`,
    `organizations/[organizationId]/settings`, `rubbish-bin`, `skill-packages`, `users`,
    `users/[user_id]` (10 pages); delete `system/admin/loading.tsx` and `system/loading.tsx`;
    `docs/patterns/route-access-control.md` (the table row, and the "Known and accepted" bullet that
    calls these calls redundant); the docstring in `src/server/system-admin-access.ts`.
  - **Do:** every system page already calls `requireSystemAdmin()` in the page and in
    `generateMetadata`. Those become the gate: `requireSystemAdmin()` is each loader's first await.
    The index's links are static, but they go in a loader that awaits the gate, behind
    `IndexListSkeleton`, so a non-admin never sees them. Then convert the pages as Task 2.
  - **Done when:** as Task 4; a non-admin gets the same response on `/system/admin` and a detail
    page as before (check what `requireSystemAdmin` does today).
- _End of group 6: group review, self-check, then **user visual checkpoint 1**: every converted
  module on 3102._

### Group 7: #487 Org dashboard and team scope

- [x] **Task 17: Org dashboard; retire `orgs/[slug]/loading.tsx`** (refactor(org-dashboard): the org dashboard renders a static frame; retire orgs/[slug]/loading.tsx) · `visual`
  - **Files:** `orgs/[slug]/page.tsx`, `src/components/organization/dashboard-content.tsx`; delete
    `orgs/[slug]/loading.tsx`. (Scratch needs nothing: `Std.SidebarInset`'s own `<Suspense>` covers
    its flag check, and there are no scratch pages on integration.)
  - **Do:** frame (`GlyphPage`, `Std.Page`, a dashboard-shaped skeleton) plus a loader that needs
    the slug only. Drop the `can(...)`-gated prefetches: each stat card goes in `ClientSuspense`, as
    on the team dashboard (#594).
  - **Done when:** the dashboard paints its frame at once with no instant insight; `npm run check`
    passes. Commit `Fixes #487`.
- [x] **Task 18: Non-blocking team layout** (refactor(team): the team layout no longer blocks on requireTeam) · `visual`
  - **Files:** `teams/[slug]/layout.tsx`, `src/hooks/use-team.tsx` (`TeamProvider`, `useTeam`,
    `useTeamSlug`), `src/components/nav/scope-switcher.tsx` (a `ScopeSwitcher_TeamName`), the team
    sidebar menus that read `useTeamSlug()`, `src/hooks/use-organization.tsx` (its docstring about
    the team layout).
  - **Do:** follow the org layout. `requireTeam` goes down as a promise (`resolveTeamContext`): the
    org part through `OrganizationProvider`'s context promise, and the team through `TeamProvider`
    as a promise that `useTeam()` reads with suspense. The switcher's label is a
    `ScopeSwitcher_TeamName` with an `ErrorBoundary`, mirroring `ScopeSwitcher_OrganizationName`.
    The team slug comes without awaiting `params` in the layout: a promise, or `useParams()` behind
    the menu boundary. A bad slug or a missing grant now shows `teams/[slug]/not-found.tsx` inside
    the frame (Decisions), and no page content renders, because every team loader awaits
    `requireTeam` first.
  - **Done when:** a team page paints the frame before `requireTeam` resolves; a user without a
    grant gets the in-frame not-found and no page data; `npm run check` passes.
- [x] **Task 19: Team module gates become siblings** (refactor(team): team module gates render beside the pages) · `visual`
  - **Files:** `teams/[slug]/{d4h,d4h-i3,d4h-nag,skill-track}/layout.tsx`;
    `src/components/team/team-d4h-not-linked.tsx` (a variant without `Std.Page`); the D4H, I3 and Nag
    team loaders; the 19 team Skill Track pages.
  - **Do:** each team module layout renders `children` plus a sibling gate, as in org scope. The
    not-linked state can't replace `children` from a sibling, so each D4H/I3/Nag team loader renders
    the not-linked variant itself when `team.d4h` is missing (they already check it on the server).
    The 19 team Skill Track loaders gain the `isTeamModuleUsable` check, returning `null` when off.
  - **Done when:** an unlinked team shows the not-linked state inside the frame on every D4H, I3 and
    Nag page; Skill Track off hides its team pages; `npm run check` passes.
- _End of group 7: group review, self-check on nzrt10._

### Group 8: #487 Instant team pages and Partial Prefetching

- [x] **Task 20: `instant` on team pages; retire the team and wrapper `loading.tsx`** (refactor(team): team pages export instant; retire the team and wrapper loading.tsx)
  - **Files:** every `teams/[slug]/**/page.tsx` (add `instant = true`, drop the "not yet" comment);
    delete `teams/[slug]/loading.tsx`; `(wrapper)/loading.tsx`, which exists for the team layout's
    `requireTeam`: delete it if `npx next build` passes, otherwise update its comment. Pattern doc:
    the `instant` rule and the team-loader `requireTeam` rule; `route-access-control.md`'s
    `requireTeam` description.
  - **Do:** as listed.
  - **Done when:** no instant insight on any team page; `npx next build` and `npm run check` pass.
- [x] **Task 21: Turn on Partial Prefetching** · `visual` (feat(next): turn on Partial Prefetching)
  - **Files:** `next.config.ts` (remove `partialPrefetching: false`), any `<Link>` that needs
    `prefetch={true}`.
  - **Do:** follow `node_modules/next/dist/docs/01-app/02-guides/adopting-partial-prefetching.md`.
    Step 1's audit is already done: there's no `prefetch={true}`, bare `prefetch` or
    `router.prefetch` in `src`. Click through the main pages in every scope. Validation is
    `manual-warning` (Decisions), so check the public routes by hand: `/`, `/docs`, the policies,
    `/auth/*`, `/forms/*`, `/invitations/*`, `/public/d4h-nag/*`. Add `prefetch={true}` only where
    URL-specific data should resolve before navigating, with a comment at each.
  - **Done when:** no startup warning, no insight on the main pages, the public pages behave as
    before; `npm run check -- --all` passes.
- _End of group 8: group review, self-check, then **user visual checkpoint 2**: team scope and
  navigation._

## Docs impact

None for the guides: the pages look the same once loaded, and only the loading states change. A bad
team slug now shows its 404 inside the team frame. No route is added or moved, so no help card
changes.

## Out of scope

- #601 per-org prerendering (wave 2, builds on Task 18).
- `orgs/[slug]/system/scratch/**` (flag-gated throwaway pages).
- The dev-only D4H equipment-categories crash in `demo` and the `performance.measure` dev error
  (both PR #691 follow-ups).

## Parked

- Dropped (2026-12-22): Lift `instantInsights.validationLevel: "manual-warning"` so public routes are validated too
  (`docs/reviews/2026-09-12-suspense-boundaries.md` §2). Decided against in this track (Decisions).
- Filed #696: Skill Track session config dialogs (`SkillTrack_SessionConfigDialogs`) read their lists with
  `useSuspenseQuery`, so the session, by-person and by-skill loaders still prefetch them from
  `?action=` (`prefetchSessionConfigDialog`). Move the dialog bodies to `ClientSuspense` and drop
  the prefetch, as the pattern doc says for search-param-gated data. (Task 3)
- Filed #697 (with the no-token error page on D4H org reference pages): `D4HModule_Teams_List` (`orgs/[slug]/d4h/teams`) reads the prefetched `listTeams` with plain
  `useQuery`, which risks a hydration mismatch; switch it to `useSuspenseQuery`. Predates this
  track. (Task 5)
- Filed #698: Skill Track Checks and Sessions are linked for viewers without the permission (403 page; predates this track).

## Review notes

- Done: Group 1: five team Skill Track pages lost their `Team_` export prefix (`teams/[slug]/skill-track/packages/page.tsx`, `packages/[package_id]/page.tsx`, `…/groups/[group_id]/page.tsx`, `skills/page.tsx`, `skills/[skill_id]/page.tsx`): restore `Team_SkillTrack_*`.
- Done: Group 1: `docs/patterns/detail-page-data-fetching.md` → "Variant: reports and matrices": the code still wraps the report in `Std.Page` inside `HydrateClient`; `Std.Page` is now in the frame.
- Done: Group 3: the `listDrafts` prefetch comment in `orgs|teams/[slug]/d4h-i3/audits/page.tsx` cites the "rows of the one list" exception, but the prefetch is unconditional: say it runs for everyone and is refused (harmlessly, nothing reads it) for viewers without `i3Audit: create`.
- Done: Group 4: Skill Package Builder package, group and skill skeletons use `mainCards={1}` but each page shows a RecordCard plus a contents list: use `mainCards={2}`. The index fallback draws `actions={2}` though both buttons are behind `skillPackage: create` (fine as the common case; leave unless the user objects).
- Done: Group 7: `src/server/team-access.test.ts` has no test of `requireTeam`'s precedence: add one where `requireSession` rejects with the sign-in redirect and one with a closed account, asserting the redirect wins and `notFound` isn't called (`getTeamAccess` resolves null first). Also share the duplicated `fulfilled()` helper in the two Skill Track hook tests if a third appears.
- Done: Group 8: `next.config.ts` `instantInsights` comment still blames `requireSession()` blocking the authenticated tree; say validation stays `manual-warning` until the public routes are converted (Parked item 1).
- Done: Group 8: `docs/patterns/detail-page-data-fetching.md` — the new "loader awaits `requireTeam(slug)` first" bullet follows "No permission check in the loader"; mark it as the one exception (the team entry gate) and mention metadata uses `getTeamAccess`.
