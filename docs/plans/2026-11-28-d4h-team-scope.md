# D4H and I3 team pages in team scope

**Date:** 2026-11-28
**Issue:** [#574](https://github.com/redcloud-nz/avut/issues/574), part of the team-scope tracking issue #520. Milestone v0.14. Builds on #524 (team scope root, [plan](2026-11-19-team-scope-root.md)) and follows the shape of #527 ([plan](2026-11-28-skill-track-team-scope.md)).
**Branch:** `feat/d4h-team-scope`, worktree `.claude/worktrees/d4h-team-scope` (dev server on its `.dev-port`, 3106)
**DB:** no migration. `Team_D4H` exists and `TeamData.d4h` already carries `d4hTeamId`. Shared `avut` is fine.
**Written against:** integration @ 1acc85ba

Every D4H and I3 page that prompts for a D4H team today moves to team scope, fixed to the team's linked D4H team: the D4H team overview, its members and equipment items, the I3 issued types, and the I3 bundle comparison. Org scope loses those pages; it keeps the catalogue, tasks and the teams list, the I3 templates, bundle definitions, forms and self-audit campaigns, D4H Nag and D4H Today.

## Decisions

- **Rule (from the issue):** a page that prompts for a team today belongs in team scope. Each team page uses the team's own link, `team.d4h.d4hTeamId`, so no picker and no D4H team id in the URL.
- **Reads go through the existing org procedures,** with `organization.id` from `requireTeam(slug)` and `teamId: team.d4h.d4hTeamId` where they take a D4H team id today. No new procedures, mutations, permissions, `ctx.logEvent` or `$transaction` changes. The D4H procedures already refuse a `teamId` the caller's token can't reach (`NotFoundError`).
- **Routes in team scope:**
  - D4H (`/teams/[slug]/d4h`): the module root is the team's D4H overview (today's `d4h/teams/[d4h_team_id]`); `items/[item_id]`; `members`; `members/[member_id]`; `members/[member_id]/items/[item_id]`.
  - I3 (`/teams/[slug]/d4h-i3`): the module root is an `Std.IndexPage` linking to Issued Types and Bundles; `issued-types`; `issued-types/[type_id]`; `bundles` (a read-only list of the org's non-deleted bundles, each linking to its comparison); `bundles/[bundle_id]` (the held/missing matrix, today's `bundles/[bundle_id]/teams/[d4h_team_id]`); `bundles/[bundle_id]/members/[member_id]`.
- **Registry:** `Modules.d4h` gains `team: { href: (teamSlug) => route("/teams/[slug]/d4h", …) }`, `Modules["d4h-i3"]` gains `team: { href: … "/teams/[slug]/d4h-i3" }` (same segments). Both stay enabled by their org settings keys, as `deriveTeamModules` handles. `d4h-i3`'s `requires: "d4h"` already applies through `isModuleEnabled`.
- **Team D4H gate.** `/teams/[slug]/d4h/layout.tsx` and `/teams/[slug]/d4h-i3/layout.tsx` are client layouts like the skill-track one: they throw `NotEnabledError` when the module is off, and render `TeamD4H_NotLinked` (new, `src/components/team/team-d4h-not-linked.tsx`) in place of the children when `useTeam().d4h` is null: an `Empty` state, "This team isn't linked to a D4H team", with a link to `/teams/[slug]/admin` (where the D4H link card is) for users who hold `team: ["update"]`. This is a UX state, not access control (the procedures are the check; `docs/patterns/route-access-control.md`). Each page also reads `team.d4h` server-side and **returns `null`** (no prefetches) when it's null, as org pages do when a module is off: a `notFound()` there would reach `teams/[slug]/not-found.tsx` instead of the layout's not-linked state.
- **Team pages use `requireTeam(slug)`, never org-slug helpers.** In team scope `slug` is the team's, so `isOrganizationModuleUsable(slug, …)` and `getOrganizationBySlug(slug)` misfire. The moved `equipment-item-page.tsx` drops its `d4h` check (the client layout gates it, as skill-track's does) and computes `withI3` from `requireTeam`'s `settings` (`isModuleUsable(await resolveModuleFlags(), "d4h-i3", …)`, or `isOrganizationModuleUsable(organization.slug, "d4h-i3")`). `generateMetadata` reads `getTeamBySlug(slug)` (metadata must not redirect).
- **No token, or a token that doesn't reach the team:** no new handling beyond today's. No token is the existing `NotConfiguredError` → PRECONDITION_FAILED → the module's error boundary, as in org scope. A token that doesn't reach the linked team: the content components already `notFound()` when `listAccessibleTeams` lacks the id; keep that. (A friendlier state for this is out of scope.)
- **Content components keep their `teamId: number` prop** (the D4H team id) and their reads. In particular the `listAccessibleTeams` read (the reach check and the D4H team title) **and its prefetch stay** on every page whose component does it: team-content, team-members-list, member-content, equipment-item-content (both reads), team-issued-types, issued-type-content, bundle-matrix and bundle-member-comparison. Don't switch the title to `useTeam().d4h.d4hTeamName` and drop the prefetch. What changes inside them:
  - **Team switchers go** (`team-content.tsx`, `team-members-list.tsx`, `team-issued-types.tsx`, `bundle-matrix.tsx`). So does the `D4HTeamPickerDialog` (`src/components/d4h/team-picker-dialog.tsx`), whose last users are these and the pages being deleted; delete it.
  - **Hrefs** become `route("/teams/[slug]/…", { slug: teamSlug, … })` with `useTeamSlug()`. These components only render in team scope now, so no `scopedRoute`.
  - **Breadcrumbs** follow AGENTS.md (no module crumb, no page crumb): overview, members list, issued types list and bundles list have none (module root or module list); a team item has none (its parent is the module root); a member shows `Members`; a member's item `Members › <member>`; an issued type `Issued Types`; a bundle comparison `Bundles`; a member comparison `Bundles › <bundle name>`.
  - **Page titles** drop the D4H team name where the trail or the scope already names it (the team is the scope, e.g. "Members", not "<team> Members"), keeping `generateMetadata` titles like "Members" so the layout template adds the team name. The D4H module root's `<h1>` stays the D4H team's title (it's that team's D4H record, and may differ from the AVUT team's name). The bundle matrix's `<h1>` becomes the bundle's name (today "Compared with <team>"); the member comparison keeps the member's name.
- **Entity links** (`src/components/entity-links/d4h-team-link.tsx`, `d4h-member-link.tsx`, `d4h-equipment-item-link.tsx`, `d4h-issued-type-link.tsx`) render a link only in team scope and only when the record belongs to the current team's D4H team (`useOptionalTeam()?.d4h?.d4hTeamId === <owner team id>`); otherwise the same text, unlinked. The member-item vs team-item choice in `D4HEquipmentItemLink` stays. `D4HIssuedTypeLink` drops its `teamId` prop if it can read the team (keep it if a caller needs it). Update `docs/patterns/entity-link.md` and `d4h-entity-links.test.tsx` (org scope: plain text; team scope, own team: team-scope href; team scope, other team: plain text).
  - So in org scope (catalogue type/model/brand/category pages, the tasks list, `D4HOwner`), D4H team, member and item names are plain text (user, 2026-11-28).
  - `D4HOwner`'s `linkable` prop (`src/components/d4h/d4h-owner.tsx`) only links in team scope now, and every caller is an org catalogue page. Drop it and render through `D4HTeamLink` (which decides), so no dead prop is left.
- **Org D4H Teams list** (`d4h-teams-list.tsx`, stays at `/orgs/[slug]/d4h/teams`): the D4H team name is plain text; a new "AVUT Team" column shows the AVUT team linked to it, linked to `/teams/<slug>/d4h` when the user holds a grant on that team (`user.listTeamGrants`, matched by team id), else plain text; empty when no team links it. The linked team comes from `teams.listTeams` (returns `TeamData` with `d4h`), matched on `d4h.d4hTeamId`; the grant from `user.listTeamGrants` (slugged, Active teams only), matched on team id. `listTeams` needs `team: ["view"]` while `listAccessibleTeams` needs nothing, so read `listTeams` with a non-suspense `useQuery` gated on `useHasPermission({ team: ["view"] })` and hide the column without it; the page prefetches both new queries (`listTeams` only when the permission holds, if that's simple server-side, otherwise always: a prefetch failure doesn't break the render). Breadcrumbs unchanged.
- **Org bundle detail** loses "Compare with a team" entirely (user, 2026-11-28). The comparison lives only in team scope.
- **Org pages deleted:** `d4h/members`, `d4h/teams/[d4h_team_id]/**` (the `_components/equipment-item-page.tsx` helper moves to the team route), `d4h-i3/issued-types`, `d4h-i3/teams/**`, `d4h-i3/bundles/[bundle_id]/teams/**`, and their `select-team.tsx` components (`src/modules/d4h/components/members/select-team.tsx`, `src/modules/d4h-i3/components/issued-types/select-team.tsx`).
- **Org sidebar and index pages:** D4H loses Members (`src/modules/d4h/components/sidebar-menu.tsx`, `orgs/[slug]/d4h/page.tsx`); I3 loses Issued Types (`src/modules/d4h-i3/components/sidebar-menu.tsx`, `orgs/[slug]/d4h-i3/page.tsx`).
- **Team sidebar:** `TEAM_MODULE_SIDEBAR` gains `d4h` → `D4H_Team_Sidebar_Menu` (Members, behind `d4hEquipment: ["view"]`) and `d4h-i3` → `D4HI3_Team_Sidebar_Menu` (Issued Types behind `i3Item: ["view"]`, Bundles behind `i3Bundle: ["view"]`), new files in each module's `components/`.
- **Permissions:** the same `<Protect>`s as the org pages had. Bundles in team scope: the list needs `i3Bundle: ["view"]`; the comparison links need what the org "Compare with a team" did (`d4hEquipment: ["view"]`, `i3Item: ["issue"]`, since the matrix reads `i3.listTemplateFits`).
- **Help cards:** routes move with their pages. `content/help/d4h.mdx` loses the org `/d4h/members` and `/d4h/teams/[d4h_team_id]…` routes and gains the team ones; `content/help/d4h-i3/bundles.mdx` swaps its two `/bundles/[bundle_id]/teams/…` routes for the team ones. Issued types were opt-outs; the team issued-types routes and the I3 team index go on `OPT_OUT_ROUTES` in their place unless a card fits. Card text: one line each that these pages live in a team now. `help-cards.test.ts` runs in CI (`npm run check` may not pick it), so run it explicitly.
- **Not touched:** D4H Nag, D4H Today, self-audit campaigns (their team choice is an AVUT team in a create dialog, not a prompt), the catalogue pages except their links, the team dashboard.

## Tasks

Every task's Done when includes `npm run check` **and** `npx vitest run src/components/docs/help-cards.test.ts` (the help-cards test may not be picked up as "related").

### Review group A: registry, links, team D4H pages

- [x] **Task 1: register D4H and I3 in team scope, with the gate**
  - **Files:** `src/lib/modules.ts`, `src/lib/modules.test.ts`, `src/components/team/team-d4h-not-linked.tsx` (new), `src/app/(wrapper)/(authenticated)/teams/[slug]/{d4h,d4h-i3}/{layout,loading}.tsx` (new), placeholder `page.tsx` for each module root (replaced in Tasks 2 and 5), help-card `routes`/opt-outs for the two roots
  - **Do:** Per Decisions (Registry, Team D4H gate). `loading.tsx` copies the org module's. Run `npx next typegen`.
  - **Done when:** `teamModules` on the real registry is `[d4h, d4h-i3, skill-track, team-admin]` in registry order; `moduleHref("d4h", { scope: "team", slug })` is `/teams/<slug>/d4h`; an unlinked team's `/teams/<slug>/d4h` shows the not-linked state.
- [x] **Task 2: team-scope D4H overview and items**
  - **Files:** `teams/[slug]/d4h/page.tsx` (replacing the placeholder), `teams/[slug]/d4h/items/[item_id]/page.tsx`, `teams/[slug]/d4h/members/[member_id]/items/[item_id]/page.tsx`, the moved `_components/equipment-item-page.tsx`, `src/modules/d4h/components/teams/team-content.tsx`, `items/equipment-item-content.tsx`, `content/help/d4h.mdx` (`routes`)
  - **Do:** Each page mirrors its org counterpart's prefetches, with `requireTeam(slug)` for the ids, `team.d4h.d4hTeamId` for `teamId` (`return null` when unlinked), per Decisions ("Team pages use `requireTeam(slug)`"). Content components per Decisions: switcher removed, team-scope hrefs, trails and titles. Follow `docs/patterns/detail-page-data-fetching.md`. The member-item page lands here (it shares the helper); its Members crumbs point at Task 3's routes, so add those two routes as placeholder pages here (Task 3 fills them). The org pages stay until Task 7; mid-branch their components may link to team routes, which is fine.
  - **Done when:** the overview and both item pages render for a linked team whose D4H team the token reaches, with no switcher and the Decisions' trails; an unlinked team shows the not-linked state on the real overview page.
- [x] **Task 3: team-scope D4H members**
  - **Files:** `teams/[slug]/d4h/members/page.tsx`, `teams/[slug]/d4h/members/[member_id]/page.tsx` (replacing Task 2's placeholders), `src/modules/d4h/components/members/{team-members-list,member-content}.tsx`, `content/help/d4h.mdx` (`routes`)
  - **Do:** As Task 2.
  - **Done when:** both pages render for a linked team, with no switcher and the Decisions' trails.
- [x] **Task 4: scope-aware D4H entity links**
  - **Files:** `src/components/entity-links/{d4h-team-link,d4h-member-link,d4h-equipment-item-link,d4h-issued-type-link}.tsx`, `d4h-entity-links.test.tsx`, `docs/patterns/entity-link.md`, `src/components/d4h/d4h-owner.tsx` and its callers (drop `linkable`), callers of `D4HIssuedTypeLink` if its props change
  - **Do:** Per Decisions (Entity links). `D4HIssuedTypeLink` targets Task 5's route; if that doesn't exist yet, add `teams/[slug]/d4h-i3/issued-types/[type_id]/page.tsx` as a placeholder here (Task 5 fills it).
  - **Done when:** the test covers org scope (text), team scope own team (team href, member item and team item), team scope other team (text); clicking through the D4H team pages stays under `/teams/<slug>/d4h`.

_End of review group A._ Visual checkpoint: D4H overview, members, a member, a member's item, a team item, an unlinked team's not-linked state.

### Review group B: I3 pages, org cleanup

- [x] **Task 5: team-scope I3 index and issued types**
  - **Files:** `teams/[slug]/d4h-i3/page.tsx` (index, replacing the placeholder), `issued-types/page.tsx`, `issued-types/[type_id]/page.tsx`, `src/modules/d4h-i3/components/issued-types/{team-issued-types,issued-type-content}.tsx`, opt-outs for the issued-types routes and the index in `help-cards.test.ts` (unless a card fits)
  - **Do:** As Task 2, per Decisions.
  - **Done when:** both issued-types pages render for a linked team with no switcher; the index links to Issued Types and Bundles under their `<Protect>`s.
- [x] **Task 6: team-scope I3 bundles**
  - **Files:** `teams/[slug]/d4h-i3/bundles/page.tsx`, `bundles/[bundle_id]/page.tsx`, `bundles/[bundle_id]/members/[member_id]/page.tsx`, `src/modules/d4h-i3/components/bundles/{bundle-matrix,bundle-member-comparison}.tsx`, `bundles/team-bundles-list.tsx` (new, or a `teamSlug`-driven mode of `bundles-list.tsx` if that stays simple), `content/help/d4h-i3/bundles.mdx` (`routes`)
  - **Do:** As Task 2, per Decisions (routes, trails, titles, permissions). The bundles list is read-only: name and description, linking to `/teams/<slug>/d4h-i3/bundles/<id>`, no create/edit/delete (`listBundles` already leaves out deleted bundles). Glorious matrix: no `Std.ScrollContainer`, `Glorious.Breadcrumbs` per AGENTS.md.
  - **Done when:** the three pages render for a linked team; the matrix (titled with the bundle's name) and member comparison show this team's members with no switcher; links stay under `/teams/<slug>/d4h-i3`.
- [x] **Task 7: remove the org pages and pickers** · `mechanical`
  - **Files:** delete the org pages and `select-team.tsx` components listed in Decisions, `src/components/d4h/team-picker-dialog.tsx`; `bundle-content.tsx` (drop "Compare with a team"); the D4H and I3 org sidebar menus and index pages; `content/help/d4h.mdx`, `content/help/d4h-i3/bundles.mdx` and `help-cards.test.ts` (drop the deleted routes)
  - **Do:** Per Decisions. Run `rm -rf .next/dev/types && npx next typegen`. Afterwards `grep -rn 'orgs/\[slug\]/d4h/members\|orgs/\[slug\]/d4h/teams/\[\|orgs/\[slug\]/d4h-i3/issued-types\|orgs/\[slug\]/d4h-i3/teams\|bundles/\[bundle_id\]/teams' src content docs/patterns` finds nothing.
  - **Done when:** the grep is clean; `npm run check -- --all` passes.
- [x] **Task 8: org D4H Teams list links linked teams; team sidebar; card text**
  - **Files:** `orgs/[slug]/d4h/teams/page.tsx` (prefetches), `src/modules/d4h/components/teams/d4h-teams-list.tsx`, `src/modules/d4h/components/team-sidebar-menu.tsx` and `src/modules/d4h-i3/components/team-sidebar-menu.tsx` (new), `src/components/nav/team-sidebar-modules.tsx`, `content/help/d4h.mdx` and `content/help/d4h-i3/bundles.mdx` (text), `AGENTS.md` (Scope roots: add D4H and I3 to the line naming org modules with a `team` entry)
  - **Do:** Per Decisions (Org D4H Teams list, Team sidebar, Help cards).
  - **Done when:** the org D4H Teams list shows each D4H team's linked AVUT team, linked to its team-scope D4H page for grant holders and text otherwise, and hides the column without `team: ["view"]` (no error); the team sidebar shows D4H (Members) and D4H I3 (Issued Types, Bundles) under their permissions; `npm run check -- --all` passes.

_End of review group B._ Visual checkpoint: team sidebar; I3 index, issued types and a type, bundles list, a bundle matrix and a member comparison; org D4H Teams list, a catalogue page's plain-text names, an org bundle without the compare button.

## Docs impact

D4H team, member and item pages and the I3 issued types and bundle comparison move from the org into each team (`/teams/<slug>/d4h`, `/teams/<slug>/d4h-i3`); org D4H/I3 lose Members, Issued Types and "Compare with a team", and catalogue pages show D4H team/member/item names without links. The D4H and I3 guide pages that describe members, issued types and bundles need updating; screenshots of those pages and the D4H/I3 sidebars change.

## Out of scope

- A friendlier state for a token that doesn't reach the team's D4H team, or for a missing token (today's error boundary and `notFound()` stay).
- Pages for D4H teams the token reaches but no AVUT team links (they lose their pages, per the issue).
- Narrowing org-scope access for team-only users (#528), including who still needs the org D4H/I3 pages.
- D4H Today (#529), D4H Nag, self-audit campaigns in team scope.
- Linking catalogue pages' D4H names into team scope.

## Parked

## Review notes

- (group A) `use-own-d4h-team-slug.ts` and `d4h-issued-type-link.tsx` read the nullable `TeamData.slug` and guard it. Add `useOptionalTeamSlug()` (the URL's slug, null outside a `TeamProvider`) to `src/hooks/use-team.tsx` and use it in both, dropping the guards.
- (group B) `content/help/d4h-i3.mdx` (the org I3 index card) still describes Issued Types and "Compare with a team". Reword the Bundles bullet to say comparing happens in a team, as `bundles.mdx` now does, and say Issued Types lives under **D4H I3** in each linked team's sidebar.
- (group B) `d4h-teams-list.tsx`: several AVUT teams can link the same D4H team (`team_d4h` is unique only on `teamId`), and `avutTeamByD4HTeamId` keeps the last one, possibly Archived or one without a grant. Show every linked team in the cell, each linked to its `/teams/<slug>/d4h` when the viewer holds a grant and plain text otherwise. Add a short comment on why the cell uses bare `EntityLink` rather than `TeamLink` (which goes to org admin).
- (group B) `teams/[slug]/d4h-i3/issued-types/[type_id]/page.tsx` `generateMetadata`: return a plain title before fetching when D4H I3 isn't usable for the team's org (`isModuleUsable` against the org's settings, as the org page did), so a disabled module doesn't send metadata to an error boundary.
- (group B visual) `bundle-member-comparison.tsx`: the bundle name in the subtitle is plain text, not an `I3BundleLink` (the trail already names the bundle). Drop the import if unused.
- (group B visual) Both issued-types empty states (list and type page) drop the D4H team name: "No equipment is issued to members" (keep any existing trailing wording/punctuation consistent). Remove props or reads that only fed the name.
