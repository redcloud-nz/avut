# Ranger: the other short lists

**Date:** 2026-12-05
**Issue:** [#634](https://github.com/redcloud-nz/avut/issues/634), second PR (the first was #652)
**Branch:** `feat/ranger-lists`, worktree `.claude/worktrees/ranger-lists` (dev port 3107)
**DB:** none. No schema change, so shared `avut`.
**Written against:** integration @ d966ca1e

Converts eight `Kaga` lists to `Ranger.List`.
`docs/patterns/ranger-list.md` is the pattern for every conversion: read it first, with
`src/modules/org-admin/components/teams/teams-list.tsx` (list) and `team-content.tsx` (record page)
as the worked example.

## Decisions

1. **Every list here has a `rowLink`.** Each has one obvious record to open. Other links in a row (a
   user's person, a rule's team and last run, a template's D4H category and type, an owner team) stay
   as ordinary links in their cells, which `Ranger` already supports. `ranger-list.md` currently reads
   as if several links rule out a `rowLink`; task 1 corrects it.
2. **`rowLink` may return `null`** for a row with no page. In team scope a D4H category or brand
   owned by another D4H team has none (`useD4HCatalogueLinkScope`), and the list must keep that.
3. **Fixed order:** by name or title, except rules, which the server already sorts by team, then day
   and time.
4. **Tabs only for Skill Packages** (Active / Archived), replacing its Status filter. The other lists
   have no status filter today. The packages list's Published filter goes too; its column still shows
   Yes or No.
5. **D4H Access Tokens lead with Label**, the record page's title, instead of ID. ID becomes an
   optional column, hidden to begin with.
6. **A template's "Not organisation records" flag gets its own column.** The badge takes focus for its
   tooltip, so it can't sit inside the row's link. The column exists only while the
   organisation-only setting is on.
7. **One bundles list for both scopes.** The team list is the org list without the Templates count,
   so the team list is deleted and team scope gains the count.
8. **Two lists may not slide into their record's page:** Skill Packages, and Rules in team scope. Their
   list is the module's index page, so opening a record shows that module's `loading.tsx` first, which
   skips the animation. Accepted as a known gap (read from the Next source, not run: check at the
   visual checkpoints). #572 gives the packages list its own route, which would fix that one.

## Conversion steps

"Convert" in a task means all of these:

- **List:** replace the `Kaga` table with `Ranger.List`. Sort with `toSorted` + `localeCompare`. Keep
  the header, actions, `<Protect>` gates and data fetching as they are. Drop the `useMemo`s that only
  served the table.
- **`rowLink`:** `href`, and a `sharedName` unique to the record type. Pass `queryKey` and
  `recordsUpdatedAt` only where the task says the types match.
- **Every `page.tsx`** for the list and the record, in each scope the task names: wrap
  `Std.ScrollContainer` in `DrilldownTransition`.
- **Record page content:** `SharedName` around the title, `drillUp` on its breadcrumbs,
  `useBackHotkey` with the breadcrumb's `href` and label. Call the hook before any early
  `notFound()` or `throw`.
- Pages below the record page (history, contents, members) are unchanged.

## Tasks

### Group A: `Ranger`, Admin and Skill Package Builder

- [x] **1. `Ranger` rows without a page** — feat(ranger): allow rows without a page (#634)
  - **Files:** `src/components/blocks/ranger.tsx`, `ranger.test.tsx`, `docs/patterns/ranger-list.md`,
    `src/components/entity-links/use-d4h-catalogue-link-scope.ts`
  - **Do:** let `rowLink` return `RangerRowLink | null`. A row with `null` isn't clickable, shows its
    first cell as plain text, and still renders an (empty) chevron cell so the columns line up. Add
    `useD4HCatalogueLinkScopes()`, which returns `(owner) => ScopeRef | null`, and have
    `useD4HCatalogueLinkScope(owner)` call it, so a list can work out a link per row. In the pattern
    doc, say `rowLink` is for a row with one main record even when other cells have links, and no
    `rowLink` is for rows with no main record.
  - **Done when:** a new test covers a `null` row (no link, same cell count, click does nothing), the
    existing `d4h-entity-links.test.tsx` passes, `npm run check`.

- [x] **2. Admin: Users** (`visual`, `mechanical`) — feat(org-admin): convert the Users list to Ranger (#634)
  - **Files:** `src/modules/org-admin/components/users/{users-list,user-content}.tsx`, the
    `orgs/[slug]/admin/users` pages, `content/help/admin/users.mdx` if its text no longer fits
  - **Do:** convert. Columns: Name; Email (searchable, stacked, optional shown); Person (a
    `PersonLink`, or "—"; searchable); Roles (stacked). No `queryKey`: the record page reads the
    same `listMembers` query.
  - **Done when:** `npm run check`; row, person link and Esc work in the browser.

- [x] **3. Admin: D4H Access Tokens** (`visual`) — feat(org-admin): convert the D4H Access Tokens list to Ranger (#634)
  - **Files:** `src/modules/org-admin/components/d4h-access-tokens/{d4h-access-tokens-list,access-token-content}.tsx`,
    the `orgs/[slug]/admin/d4h-access-tokens` list and `[token_id]` pages
  - **Do:** convert. Columns: Label (falls back to `Access Token: <id>`, as the page's title does;
    searchable), ID (monospace, searchable, optional hidden), Access (stacked), Server, Created At
    (optional shown). Types match, so pass `queryKey` (`getOrganizationAccessToken`) and
    `recordsUpdatedAt`.
  - **Done when:** `npm run check`; opening a token renders at once.

- [x] **4. Skill Package Builder: Packages** (`visual`, `mechanical`) — feat(skill-package-builder): convert the Packages list to Ranger (#634)
  - **Files:** `src/modules/skill-package-builder/components/{packages-list,package-content}.tsx`, the
    `orgs/[slug]/skill-package-builder` index and `packages/[package_id]` pages
  - **Do:** convert. Tabs Active / Archived. Columns: Name, Description (searchable, stacked),
    Published (Yes/No). Keep the Artie empty state for an organisation with no packages. Types match
    (`getPackage`), so pass `queryKey` and `recordsUpdatedAt`. An archived package's breadcrumb and
    Esc go to `?tab=archived`: do that in `package-content.tsx`, leaving `packageBreadcrumbs()` as it
    is for the pages below.
  - **Done when:** `npm run check`; both tabs work, and Esc from an archived package returns to its tab.

**Review group A after task 4, then visual checkpoint 1.**

### Group B: D4H, D4H I3 and Attendance Reminders, org and team scope (`visual`)

- [x] **5. D4H: Equipment Categories and Brands** (`visual`)
  - **Files:** `src/modules/d4h/components/catalogue/{categories-list,brands-list,category-content,brand-content}.tsx`,
    the `d4h/categories` and `d4h/brands` list and record pages under both `orgs/[slug]` and
    `teams/[slug]`
  - **Do:** convert both. `rowLink` uses `useD4HCatalogueLinkScopes()` with `scopedRoute`, and returns
    `null` where there's no page. Columns: Title; Types or Models (the count); Owner (`D4HOwner`,
    stacked). No `queryKey`: the record pages read the list's own query.
  - **Done when:** `npm run check`; both lists work in org scope.

- [x] **6. D4H I3: Bundles** (`visual`, `mechanical`)
  - **Files:** `src/modules/d4h-i3/components/bundles/{bundles-list,bundle-content}.tsx`, delete
    `team-bundles-list.tsx`, the `d4h-i3/bundles` list and `[bundle_id]` pages in both scopes
  - **Do:** convert, using one list for both scopes with `useScopedRoute`. Columns: Name, Description
    (searchable, stacked), Templates (the count). No `queryKey`: the types differ.
  - **Done when:** `npm run check`; nothing imports the deleted file.

- [x] **7. D4H I3: Templates** (`visual`)
  - **Files:** `src/modules/d4h-i3/components/templates/{templates-list,template-content}.tsx`, the
    `d4h-i3/templates` list and `[template_id]` pages in both scopes
  - **Do:** convert. Columns: Name; Check (the `OtherRecords` badge, stacked, only while
    `organisationOnlyId` is set); D4H Category and D4H Type (their existing links); Variants (the
    count). Keep the non-suspending D4H queries and `flaggedIds` as they are. Drop the commented-out
    status column. No `queryKey`: the types differ.
  - **Done when:** `npm run check`; the list renders without a D4H token.

- [x] **8. D4H Attendance Reminders: Rules** (`visual`)
  - **Files:** `src/modules/d4h-nag/components/{rules-list,rule-content}.tsx`, the `d4h-nag` index and
    `rules/[rule_id]` pages in both scopes
  - **Do:** convert, in the server's order. Columns: When (searchable); Team (`TeamLink`, searchable,
    stacked, org scope only); Window; Status (searchable, stacked; keep the paused reason's `title`);
    Last Run (its existing link). Types match (`getRule`), so pass `queryKey` and
    `recordsUpdatedAt`. The org page's title is `<team>: <schedule>`, so put `SharedName` around the
    schedule only.
  - **Done when:** `npm run check`; the Last Run and Team links open their own pages, not the rule.

- [x] **9. Docs for the finished set** (`mechanical`) — docs(ranger): point the unconverted-lists notes at #635-#638 (#634)
  - **Files:** `docs/conventions-checklist.md`, `docs/patterns/ranger-list.md`, `content/help/`
  - **Do:** remove the "lists not yet converted are tracked in #634" and "lists still to convert" notes,
    pointing instead at #635–#638 for the Skill Track and Invitations lists. Check the help cards for
    the converted screens and fix only what is now wrong.
  - **Done when:** `npm run check`.

**Review group B after task 9, then visual checkpoint 2.** The admin test account can't open the only
D4H-linked team, so the user looks at the team-scope pages.

## Docs impact

Users, D4H Access Tokens, Skill Packages, Equipment Categories and Brands, I3 Bundles and Templates,
and Attendance Reminder Rules lists look and work differently (row click, Esc, no sorting or paging).
Touches those modules' guide pages and any screenshot of these lists. The item goes on the v0.14 docs
issue (#565).

## Out of scope

- Skill Track: Packages (#635), Sessions (#636), Assessors (#638). Admin: Invitations (#637).
- The lists inside record pages (a category's types, a brand's models, a rule's runs).
- The animation gaps listed in #634.
- Personnel: the optional Teams column in #634's list. Dropped by the user at plan approval.

## Parked

- #658: the person page's Team Memberships card lists teams that are in the Rubbish bin: `listTeamMemberships`
  doesn't filter on the team's status (`src/modules/org-admin/components/personnel/team-memberships.tsx`).
- #659: changing a team's memberships doesn't refresh `listTeamMemberships` read with only `organizationId`
  (the filters in `src/client/teams-effects.ts` add `teamId` or `personId`), so Skill Track's change
  personnel dialog (`change-session-personnel.tsx`) can be up to 10 minutes out of date.

## Review notes

- Task 3: `refreshToken` in `src/client/d4h-access-tokens-effects.ts` should also invalidate
  `listOrganizationAccessTokens`, now that the list's copy can seed the token's page.
- Task 4: nothing passes `null` to `packageBreadcrumbs()` any more. Drop `| null` and its early return.
- Task 1: rewrap the overlong doc comment line in `use-d4h-catalogue-link-scope.ts`.
