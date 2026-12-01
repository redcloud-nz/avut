# Team-scope D4H Categories, Brands, Types, Models and Tasks

**Date:** 2026-12-01
**Issue:** [#613](https://github.com/redcloud-nz/avut/issues/613)
**Branch:** `feat/team-d4h-catalogue`, worktree `.claude/worktrees/team-d4h-catalogue` (dev port in `.dev-port`)
**DB:** no migration, shared `avut`
**Written against:** integration @ 243eef8d

The team D4H module (`/teams/[slug]/d4h`) has only an overview, Members and item pages. Add the
equipment catalogue (Categories, Brands, and the category/brand/type/model detail pages) and the
Tasks queue there, limited to the team's linked D4H team. All read-only, like the org pages.

## Decisions

- **Tasks means AVUT's D4H task queue** (`d4hTasks.listOpenTasks`: Retire, SetSerial, SetVariant,
  MarkLost), not D4H's own Tasks module (`/v3/{context}/{id}/tasks`), which AVUT doesn't use. In team
  scope it lists only tasks on the linked D4H team, still filtered by the viewer's D4H permission
  as in the org. (User, 2026-12-01.)
- **Team type and model pages too** (`/teams/[slug]/d4h/types/[type_id]`, `/models/[model_id]`),
  so a category's types and a brand's models link within the team scope. Their item lists show only
  items the linked team **owns**: a team context's equipment list can include items another team
  owns, and those are dropped, as `filterTeamIssuedItems` does (their item page would be not found).
  (User, 2026-12-01; owner filter from plan review.)
- **No API probe or new fetch path.** The org catalogue lists already fetch each team's records
  through the team context (`/v3/team/{id}/equipment-*`, `fetchD4HTeamCatalogueList`) and union
  them; nothing reads the organisation context. The team pages are one team's slice of that. What
  a team context returns (team-owned and organisation-owned records?) is read off the new pages'
  Owner column at the visual check, recorded under Findings below, and offered as a note on #613.
  (User, 2026-12-01.)
- **Same procedures, optional `teamId`.** The catalogue procedures (`listEquipmentCategories`,
  `listEquipmentBrands`, `listEquipmentKinds`, `listEquipmentModels`, `listEquipmentKindItems`,
  `getEquipmentModel`) and `d4hTasks.listOpenTasks` take an optional `teamId`. Without it they
  behave as today (every team the token reaches). With it they read only that D4H team, and the
  catalogue ones throw `NotFoundError` when the token can't reach it, as `listTeamMembers` does.
  Mutation effects already invalidate by partial input (`queryFilter({ organizationId })`), so the
  `teamId` variants are covered with no effect changes.
- **One set of components for both scopes.** The catalogue and tasks components read the scope's
  D4H team from a new hook, `useScopeD4HTeamId()`, pass it as `teamId`, and build links and trails
  with `useScopedRoute`. No `teamId` prop threading from pages.
- **The four catalogue entity links become scope-aware** (`D4HEquipmentCategoryLink`,
  `…TypeLink`, `…BrandLink`, `…ModelLink`): team pages in team scope, org pages in org scope. That
  also moves the team-scope links on item, member, I3 issued-type and bundle pages onto team pages.
  All their callers render in the org or team scope, so `useScopedRoute` doesn't throw. If the
  visual check shows a team context leaves out records those pages link to (e.g. org-owned types),
  the links fall back to the org page for records the team context doesn't return. Decided at the
  checkpoint with the evidence, not before.
- **Caching: parity with the org** (User, 2026-12-01: park as a follow-up). The issue asks for `"use cache"`
  fetches, but the org catalogue lists are uncached today (`fetchD4HTeamCatalogueList` takes the
  raw token, not a credential ref). The team pages reuse the same fetchers; caching them for both
  scopes is parked.
- **Permissions as in the org:** `d4hEquipment: ["view"]` for the catalogue, `d4hTask: ["view"]`
  for Tasks, on the sidebar entries and overview tiles. The org-module and linked-team gates come
  from the existing team D4H layout and each page's `requireTeam` / `isTeamModuleUsable` check. A
  viewer with no personal D4H token gets PRECONDITION_FAILED from the procedures and sees the page
  error boundary, as on the team Members page today.

## Tasks

### Review group 1: data layer

- [x] **Task 1: `teamId` on the catalogue procedures** — feat(d4h): optional teamId on the catalogue procedures
  - **Files:** `src/trpc/routers/d4h-api-router.ts`, `src/trpc/routers/d4h-api-router.test.ts`
  - **Do:** Add `teamId: z.number().optional()` input to `listEquipmentBrands`,
    `listEquipmentCategories`, `listEquipmentKinds`, `listEquipmentModels`, `listEquipmentKindItems`
    and `getEquipmentModel`. Factor one helper next to `listItemsAcrossTeams`, e.g.
    `catalogueTeams(d4HTeams, teamId?)`: all reachable teams when `teamId` is undefined,
    `[thatTeam]` when it's reachable, else `NotFoundError(\`D4H team ${teamId} not found.\`)`. Use it
in place of `metadata.d4HTeams`in each list's`Promise.all`. Keep the owner resolution against
the token's full metadata (`resolveCatalogueOwner`needs every team and organisation). For`listEquipmentKindItems`and`getEquipmentModel`'s items with `teamId`set: list only through
that team, and keep only items with`item.owner.id === teamId`(as`filterTeamIssuedItems`in`src/server/d4h-api/equipment.ts` does), so every row is attributed to that team. Update each
    procedure's JSDoc for the optional team. Procedures stay alphabetical.
  - **Done when:** tests cover, for at least categories, kinds, `listEquipmentKindItems` and
    `getEquipmentModel`: no `teamId` unions every team (existing tests still pass); `teamId` fetches
    only that team; an unreachable `teamId` is NOT_FOUND; an item the team lists but another team
    owns is left out. `npm run check` passes.

- [x] **Task 2: `teamId` on `listOpenTasks`** — feat(d4h): optional teamId on listOpenTasks
  - **Files:** `src/trpc/routers/d4h-tasks-router.ts`, `src/trpc/routers/d4h-tasks-router.test.ts`
  - **Do:** Optional `teamId: z.number().int().optional()` input. With it, keep only that team from
    the permission-filtered `members` map before calling `D4HTasks.listOpen` (a team the viewer's
    D4H account has no task permission on gives `[]`). Don't throw for an unreachable team: the
    list is permission-filtered, not a lookup. Update the JSDoc.
  - **Done when:** tests cover a `teamId` returning only that team's tasks and a `teamId` without
    task permission returning `[]`. `npm run check` passes.

### Review group 2: routes and links

- [x] **Task 3: team catalogue and tasks pages** — feat(d4h): team catalogue and tasks pages `mechanical`
  - **Files:** new pages under `src/app/(wrapper)/(authenticated)/teams/[slug]/d4h/`:
    `categories/page.tsx`, `categories/[category_id]/page.tsx`, `brands/page.tsx`,
    `brands/[brand_id]/page.tsx`, `types/[type_id]/page.tsx`, `models/[model_id]/page.tsx`,
    `tasks/page.tsx`; `content/help/d4h.mdx` (routes only)
  - **Do:** Mirror the org pages (`/orgs/[slug]/d4h/{categories,brands,types,models,tasks}/…`) with
    the team page shape of `teams/[slug]/d4h/members/page.tsx`: `requireTeam(slug)`, return `null`
    when `!team.d4h` or `!isTeamModuleUsable(settings, "d4h")`, then prefetch the same queries as
    the org page with `teamId: team.d4h.d4hTeamId` added (Task 1/2 inputs). They render the existing
    components unchanged for now; Tasks 5 and 6 make those pass `teamId` too. `generateMetadata`
    follows `equipmentItemMetadata` in `teams/[slug]/d4h/_components/equipment-item-page.tsx` (no
    `requireTeam`, `getTeamBySlug`, `connection()` before the flag check, PRECONDITION_FAILED
    fallback title). Titles as in the org. Add the seven routes to `content/help/d4h.mdx`'s
    `routes` in this commit, so `src/components/docs/help-cards.test.ts` passes. Run
    `npx next typegen`. Follows `docs/patterns/detail-page-data-fetching.md`.
  - **Done when:** `npm run check -- --all` passes (it includes the help-card test).

- [x] **Task 4: scope-aware catalogue entity links** — feat(d4h): scope-aware catalogue entity links
  - **Files:** new `src/hooks/use-scope-d4h-team-id.ts`;
    `src/components/entity-links/d4h-equipment-{category,type,brand,model}-link.tsx`;
    `src/components/entity-links/d4h-entity-links.test.tsx`; `docs/patterns/entity-link.md`
  - **Do:** `useScopeD4HTeamId()` returns the linked `d4hTeamId` in team scope, `undefined` in org
    scope, and `null` in a team scope with no D4H link (callers treat `null` as nothing to query; it
    can't happen on today's pages, which return `null` when unlinked). The four links build their
    `href` with `useScopedRoute()` over the org and team patterns. Tests: mock
    `@/hooks/use-current-scope` (vitest has no `PathnameContext`), keep the org cases, add a team
    case per link. Update `docs/patterns/entity-link.md`: the catalogue links follow the scope.
  - **Done when:** link tests pass for both scopes; `npm run check` passes.

### Review group 3: team-scope components (visual)

- [x] **Task 5: scope-aware catalogue components** — feat(d4h): scope-aware catalogue components `visual`
  - **Files:** `src/modules/d4h/components/catalogue/{categories-list,category-content,brands-list,brand-content,type-content,model-content}.tsx`
  - **Do:** Each passes `teamId: useScopeD4HTeamId() ?? undefined` in every `queryOptions` input
    (matching the page prefetches, so the keys hit), and builds its breadcrumbs with
    `useScopedRoute`. In team scope, drop the **Team** column from the type and model item tables
    (Task 1 makes every row the one team). Open in D4H: pass `ownerTeamId(owner) ?? scopeTeamId` so
    an organisation-owned record opens under the linked team's subdomain in team scope. Org
    rendering unchanged. JSDoc "across every team" → "in the scope's teams".
  - **Done when:** org pages render as before; team pages show only the linked team's records;
    `npm run check` passes.

- [x] **Task 6: team Tasks list** — feat(d4h): team-scoped D4H tasks list `visual`
  - **Files:** `src/modules/d4h/components/tasks/d4h-tasks-list.tsx`
  - **Do:** `D4HModule_D4HTasks_List` passes `teamId` from `useScopeD4HTeamId()`; in team scope it
    renders the rows as one `ItemGroup` with no per-team heading. Empty state unchanged.
  - **Done when:** the team page lists only the linked team's tasks; the org page is unchanged;
    `npm run check` passes.

- [x] **Task 7: sidebar, overview tiles and help card text** `visual` — feat(d4h): team sidebar, overview tiles and help text for the catalogue and tasks
  - **Files:** `src/modules/d4h/components/team-sidebar-menu.tsx`,
    `src/modules/d4h/components/teams/team-content.tsx`, `content/help/d4h.mdx`
  - **Do:** Team sidebar: after Members, add **Equipment Categories** and **Equipment Brands**
    (inside the existing `d4hEquipment: ["view"]` `Protect`) and **Tasks** (its own
    `d4hTask: ["view"]` `Protect`), as in the org `sidebar-menu.tsx`. Overview: tiles for the same
    three under the same permissions, in the Members tile's style. Help card body: the team's D4H
    section also has Equipment Categories, Equipment Brands and Tasks for its own D4H team (stay
    under 250 words).
  - **Done when:** `npm run check -- --all` passes.

Visual checkpoint after group 3: a linked team's D4H section (sidebar, overview, each new page),
following a type or category link to an org-owned record from a team item or bundle page, and the
org pages unchanged.

## Findings

- A team context (`/v3/team/{id}/equipment-*`) returns both the records the team owns and those
  the D4H organisation owns: the team Equipment Categories and Equipment Brands pages show both
  kinds of owner (visual check, 2026-12-01). So catalogue links from team item and bundle pages
  resolve on the team pages, and no fallback to the org pages is needed.
- Visual-check change: the team D4H root became a `Std.IndexPage` of tiles like the org's, and
  the linked D4H team's card and Open in D4H moved to a new `/teams/[slug]/d4h/team` page.

## Docs impact

Team D4H section gains Equipment Categories, Equipment Brands (with category, type, brand and model pages) and Tasks for its linked D4H team; `content/docs/d4h` team section and team D4H sidebar/overview screenshots.

## Out of scope

- D4H's own Tasks module (`/v3/{context}/{id}/tasks`).
- Caching the catalogue fetchers (see Parked).
- Writing to the catalogue (it's read-only in both scopes).

## Parked

- Cache the D4H catalogue fetchers (`fetchD4HTeamCatalogueList`) with `"use cache"` + `cacheTag`
  through a credential ref, for both scopes. #613 asked for it; the org lists are uncached today.
  Filed as #621.
- Trim `content/help/d4h.mdx` to the 250-word card limit: it was ~346 words before this branch
  (351 after Task 7), so the trim is a whole-card rewrite, not part of #613. Filed as #622.

## Review notes

- Group 1 (Task 1): add `teamId` tests for `listEquipmentBrands` and `listEquipmentModels` (union without `teamId`, one team with it, NOT_FOUND for an unreachable team), as for categories and kinds; a table over all four list procedures is fine.
- Group 2 (Task 3): rename the local `categorys` → `categories` in `teams/[slug]/d4h/categories/[category_id]/page.tsx`. (The help-card route order is already fixed, in the Team page commit.)
- Group 2 (Task 4): `docs/patterns/entity-link.md` still says each wrapper sources `organization.slug` from `useOrganization()`; limit that to the `route()` wrappers and say the catalogue links take the slug from the scope via `useScopedRoute()`. Add a small test for `useScopeD4HTeamId` (org → `undefined`, linked team → id, unlinked team → `null`).
- Group 3 (Tasks 5–6): `useScopeD4HTeamId`'s JSDoc says callers treat `null` as nothing to query, but the components fold it into `undefined` (every team). Update the hook's JSDoc to say callers may fold `null` into `undefined` because an unlinked team's D4H pages never render (the page returns `null`, the layout shows the not-linked state).
