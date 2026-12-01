# D4H Attendance Reminders in team scope

**Date:** 2026-12-01
**Issue:** [#611](https://github.com/redcloud-nz/avut/issues/611), part of the team-scope work (#520), milestone v0.14. Follows #574's pattern ([plan](2026-11-28-d4h-team-scope.md), PR #607) and #527's for lists shared between scopes ([plan](2026-11-28-skill-track-team-scope.md)).
**Branch:** `feat/d4h-nag-team-scope`, worktree `.claude/worktrees/d4h-nag-team-scope` (dev server on its `.dev-port`, 3107)
**DB:** no migration. `D4HNagRule`, `D4HNagRun` and `D4HNagOptOut` already carry `teamId`. Shared `avut` is fine.
**Written against:** integration @ 243eef8d

D4H Attendance Reminders (`d4h-nag`) gains a team scope at `/teams/[slug]/d4h-nag`: the team's rules (list and detail) and their runs, with full editing. Opt-outs stay in the org scope only (user, 2026-12-01: whether to keep opt-outs at all is being reconsidered, so they don't get a team page). The org scope keeps every team, unchanged.

## Decisions

- **Same components, both scopes.** The module's components render in the org and team scopes. They tell which one with `useOptionalTeam()` (`src/hooks/use-team.tsx`), as `useSkillTrackScope` does, and build links with `useScopedRoute()` (`src/hooks/use-scoped-route.ts`). No copies of the components.
- **The rules list is filtered on the server.** `d4hNag.listRules` takes an optional `teamId` (`TeamId.schema.optional()`), as `skillCheckSessions.listSessions` does. The service function takes it as a second argument: `listRules(ctx, { teamId }: { teamId?: TeamId } = {}, deps = defaultRunnabilityDeps)` (its `deps` moves to third; update the test calls that pass it), adding `...(teamId && { teamId })` to `where`. The procedure has no `.input` today; add `.input(z.object({ teamId: TeamId.schema.optional() }))` as `listSessions` does. `listRuns` stays per rule (there is no runs list page). Team pages pass `teamId: team.id` (the AVUT team id, not the D4H one). The `d4hNagEffects` invalidations filter on `{ organizationId }` only, which partially matches the team-filtered query keys, so they need no change.
- **Permissions: as in the org scope.** Every procedure keeps its `d4hNag` permission; team pages read and write through the org procedures with the team's org id, as other team pages do. The `<Protect>`s stay. The team sidebar hides the module without `d4hNag: ["view"]`, as `OrgSidebar_Modules` does (`src/components/nav/team-sidebar-modules.tsx` gains the same filter).
- **Registry:** `Modules["d4h-nag"]` gains `team: { href: (teamSlug) => route("/teams/[slug]/d4h-nag", { slug: teamSlug }) }`. `teamModules` becomes `[d4h, d4h-i3, d4h-nag, skill-track, team-admin]`; update `src/lib/modules.test.ts`. `requires: "d4h"` already applies through `isModuleEnabled`.
- **Team gate**, as #574's: `/teams/[slug]/d4h-nag/layout.tsx` is a client layout that wraps the children in `D4HNag_ModuleGate` (which already reads `useOrganization()`, and the team layout provides the team's org) and renders `TeamD4H_NotLinked` in their place when `useTeam().d4h` is null. `loading.tsx` copies the team D4H one. Each page uses `requireTeam(slug)` (never org-slug helpers: `slug` is the team's), and returns `null` with no prefetches when `team.d4h` is null or `!(await isTeamModuleUsable(settings, "d4h-nag"))`. `generateMetadata` uses `getTeamBySlug(slug)` and returns a plain title when the module isn't usable, as `teams/[slug]/d4h-i3/issued-types/[type_id]/page.tsx` does.
- **Routes:** `/teams/[slug]/d4h-nag` (rules, the module root), `/rules/[rule_id]`, `/runs/[run_id]`, mirroring the org routes. No `/opt-outs`.
- **A rule or run of another team is not found.** The team rule and run pages `fetchQuery` the record (they already do in `generateMetadata`) and call `notFound()` when `rule.team.id` / `run.teamId` isn't `team.id`, after the `team.d4h` / `isTeamModuleUsable` early returns (so an unusable module never calls `getRule`, which works out runnability through D4H). Deliberately unlike Skill Track, which opens other teams' sessions read-only in team scope (`useSessionAccess().foreign`): a reminder rule has no reason to be seen from another team, so don't copy that. The procedures don't change: `d4hNag: ["view"]` already sees every team's rules in the org scope.
- **What changes in team scope:**
  - **Rules list** (`rules-list.tsx`): reads `listRules` with `teamId`; no Team column, no team name under the When link; initial sort by `schedule` (week order) instead of `team`. Hrefs to rules and runs are scoped.
  - **New Rule** (`create-rule-dialog.tsx`): no team picker and no `listEligibleTeams` read; `teamId` is the team's, as the default value, with `D4HNag_RuleFormFields` given no `teams` (the update dialog already uses it this way). Navigates to the scoped rule page. The submit button's `disabled={teams.length === 0}` applies only in org scope.
  - **Rule page** (`rule-content.tsx`): the `Rules` crumb is scoped; the Team row is left out (the team is the scope). The `<h1>` drops the team name: `rule.schedule` in team scope, `${team}: ${schedule}` in org scope. The run-now confirm text keeps the team name. Runs table and run links scoped (`runs-table.tsx`, the latest-run link in `rule-content.tsx`).
  - **Delete rule** (`delete-rule-dialog.tsx`): navigates to the scoped rules list.
  - **Run page** (`run-content.tsx`): crumbs `Rules › <rule>` scoped, the rule crumb labelled with the rule page's heading: `rule.schedule` in team scope, `${team}: ${schedule}` in org scope (today's `Rule for <team>` doesn't match that heading either). The Rule row's link reads the same. This needs the run to carry its rule's schedule: `D4HNagRunDetail` gains `ruleSchedule: string | null` (`null` once the rule is deleted), from `requireRunById` selecting `rule { weekday, hour }` and `describeSchedule` (Task 1). No Team row; the `<h1>` is `Run`/`Dry Run` without the team name in team scope.
  - **Sidebar:** with only Rules, the module is a plain `NavItem` (no `TEAM_MODULE_SIDEBAR` entry) linking to the rules list, its module root. An unlinked team's link shows the not-linked state, as the D4H section's own link does.
  - **Metadata titles** in team scope: `Rules`, the rule's schedule, `Run`/`Dry Run`, each `· D4H Attendance Reminders` (`TITLE_SEPARATOR`); the team layout's template adds the team name.
- **No D4H token:** nothing new. `listRules`/`getRule` already report `pausedReason: "no-token"`; check it at the visual checkpoint.
- **Org scope stays as it is:** every team, the Team column and picker, `TeamLink`s, titles with the team name, and the Opt-outs page.
- **Org scope's run title and crumbs** change only as the run-page bullet says (the rule crumb's label).
- **Help card:** `content/help/d4h-nag.mdx` gains the three team routes, and a line that each D4H-linked team has its own Rules page and rule and run pages, while opt-outs are managed in the organisation. `help-cards.test.ts` runs in CI and may not be "related", so run it explicitly.
- **AGENTS.md:** add `d4h-nag` to the Scope roots line naming the org modules with a `team` entry.

## Tasks

Every task's Done when includes `npm run check`. Tasks touching help cards also run `npx vitest run src/components/docs/help-cards.test.ts`.

### Review group A: data layer

- [x] **Task 1: team filter on `listRules`; rule schedule on a run** — feat(d4h-nag): filter listRules by team; give a run its rule's schedule
  - **Files:** `src/server/services/d4h-nag.ts`, `src/trpc/routers/d4h-nag-router.ts`, `src/server/services/d4h-nag.test.ts`, `src/trpc/routers/d4h-nag-router.test.ts`
  - **Do:** Per Decisions (The rules list is filtered on the server; the run page's `ruleSchedule`). Update the JSDoc on the procedure and function ("only one team's when `teamId` is given"). Files also: `src/lib/schemas/d4h-nag.ts` (`D4HNagRunDetail`).
  - **Done when:** tests show `listRules` returns only that team's rules with `teamId`, and every team's without; `requireRunById` returns `ruleSchedule` (and `null` for a deleted rule's run); existing tests pass.

_End of review group A._

### Review group B: team scope UI

- [x] **Task 2: register `d4h-nag` in team scope, with the gate and sidebar** — feat(d4h-nag): register D4H Attendance Reminders in team scope
  - **Files:** `src/lib/modules.ts`, `src/lib/modules.test.ts`, `src/app/(wrapper)/(authenticated)/teams/[slug]/d4h-nag/{layout,loading}.tsx` (new), a placeholder `teams/[slug]/d4h-nag/page.tsx` (replaced in Task 4), `src/components/nav/team-sidebar-modules.tsx`, `content/help/d4h-nag.mdx` (`routes`: the root)
  - **Do:** Per Decisions (Registry, Team gate, Sidebar, Permissions). Run `npx next typegen`.
  - **Done when:** `teamModules` is `[d4h, d4h-i3, d4h-nag, skill-track, team-admin]` (rename the test title at `modules.test.ts` l.128 too); `moduleHref("d4h-nag", { scope: "team", slug })` is `/teams/<slug>/d4h-nag`; the team sidebar shows D4H Attendance Reminders (a plain link) only with `d4hNag: ["view"]` and the module on; an unlinked team's `/teams/<slug>/d4h-nag` shows the not-linked state.
- [x] **Task 3: team rule and run pages** — feat(d4h-nag): team rule and run pages · `visual`
  - **Files:** `teams/[slug]/d4h-nag/rules/[rule_id]/page.tsx`, `teams/[slug]/d4h-nag/runs/[run_id]/page.tsx`, `src/modules/d4h-nag/components/{rule-content,delete-rule-dialog,runs-table,run-content}.tsx`, `content/help/d4h-nag.mdx` (`routes`)
  - **Do:** Pages mirror the org pages' prefetches (`getRule` + `listRuns`; `getRun`), per Decisions (Team gate, A rule or run of another team, Rule page, Delete rule, Run page). Follow `docs/patterns/detail-page-data-fetching.md`. The `Rules` crumb points at Task 2's placeholder root.
  - **Done when:** both pages render for a linked team's rule and run, with scoped crumbs and links and no Team row; deleting a rule returns to `/teams/<slug>/d4h-nag`; a rule or run of another team is a 404; the org rule and run pages are unchanged apart from the rule crumb's label.
- [x] **Task 4: team rules list and New Rule** — feat(d4h-nag): team rules list and New Rule · `visual`
  - **Files:** `teams/[slug]/d4h-nag/page.tsx` (replacing the placeholder), `src/modules/d4h-nag/components/{rules-list,create-rule-dialog}.tsx`, `content/help/d4h-nag.mdx` (card text), `AGENTS.md`
  - **Do:** The page prefetches `listRules` with `teamId`, per Decisions (Team gate, Rules list, New Rule, Help card, AGENTS.md). Follow `docs/patterns/mutation-dialog.md`.
  - **Done when:** the list shows only this team's rules, with no Team column, linking to the team rule and run pages; New Rule creates a rule for this team with no picker and lands on the team-scope rule page; the org list and dialog are unchanged; `npm run check -- --all` passes.
    _End of review group B._ Visual checkpoint: team sidebar; team rules list, New Rule, a rule page, a run page; an unlinked team's not-linked state; the org rules and run pages unchanged.

## Docs impact

D4H Attendance Reminders now also lives in each D4H-linked team (`/teams/<slug>/d4h-nag`): that team's rules and runs, with New Rule fixed to the team; opt-outs stay in the organisation. The D4H Attendance Reminders guide page gains a section on the team pages; new screenshots of the team rules page and the team sidebar.

## Out of scope

- Narrowing org-scope access for team-only users (#528). `d4hNag` permissions are org roles (owners and admins today), so a team-only user still sees nothing here until #528 decides how team roles map.
- Opt-outs in team scope, and whether to keep opt-outs at all (a follow-up issue, see Parked).
- A team-wide runs list (there is none in the org scope either).
- Changes to the public opt-out page or the reminder emails' links.

## Parked

- Filed as #619. Decide whether to remove D4H reminder opt-outs altogether (the public page, email link token, runner skip check, `D4HNagOptOut`, the org Opt-outs page). Raised by the user 2026-12-01 while planning #611.

## Review notes

- (group A) `src/trpc/routers/d4h-nag-router.test.ts` "lists every team's rules without a teamId" relies on test order: teamB's only rule is `ruleToDelete`, which the opt-out-by-token block deletes (fixtures seeded once in `beforeAll`). Give teamB a rule nothing deletes, or assert on rule ids no test removes.
- (group B) `teams/[slug]/d4h-nag/rules/[rule_id]/page.tsx`: start the `listRuns` prefetch before awaiting `getRule`'s `fetchQuery` (still after the early returns), so the two don't run one after the other.
