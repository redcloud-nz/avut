# Plan: static frames — layouts pass context down as promises (#592)

**Date:** 2026-12-01
**Issue:** [#592](https://github.com/redcloud-nz/avut/issues/592) (step 2 of the #552 rollout)
**Branch:** `feat/layout-promises`, worktree `.claude/worktrees/layout-promises`
**DB:** no migration; shared `avut`
**Written against:** integration @ 243eef8d

**Reference:** the spike review `docs/reviews/2026-11-23-static-frames-spike.md`, on the local branch `docs/static-frames-spike` (read it with `git show docs/static-frames-spike:docs/reviews/2026-11-23-static-frames-spike.md`; §3, §4 and §6 matter most). The recommended code is on the local branch `spike/current-user-prefetch` (`3d07ad0e`, based on `integration @ 0700c03a`; not for merging). Each task names the spike commits to read. **Port, don't cherry-pick:** `integration` has moved 135 commits since (#575 What's new, #561/#555 detail-page actions, team-scope D4H/I3/Skill Track layouts), and the spike carries `SPIKE` comments, a simulated-delay shim and a team-page conversion that stay out.

**Production check (tasks 3, 4, 7).** Dev renders on demand and doesn't postpone `useSearchParams`/`usePathname`, so a frame that falls back to `(wrapper)/loading.tsx` looks fine in dev. Where a task says "production check", that means: run `npx next build` (**not** `npm run build`, which runs `prisma migrate deploy` against shared `avut`), then `npx next start -p $(cat .dev-port)` with the dev server stopped. The build must pass, and the HTML of a hard load must contain what the task says, before any streamed chunk (`curl -s` with the signed-in cookie, or `avut-test-in-browser` with JS disabled). In production, better-auth trusts only its `baseURL` origin, so sign in with curl sending `Origin: http://localhost:3000` (no scratch page exists on this branch, so the scratch layout is not walked).

## Decisions

- **Shape:** the review's §4 shape, as on `spike/current-user-prefetch`. The current user goes down as an unawaited promise and becomes pending queries in `CurrentUserProvider` (`usePrefetchQuery`); the org goes down as a promise, and `useOrganization()` seeds per reader with `initialData`; each scope root renders its own `ScopeShell`; the navbar is static.
- **Left out of the port:** `83052c5b` (simulated server delay, which is also the only change to `src/server/session.ts` and `src/trpc/init.ts`), `367d2379` (`prefetch = "partial"` on the team page), and every page conversion. That includes the team page and its test, `saratoga-skeleton.tsx`, and `team-content.tsx`'s Access-card change. Those are step 3.
- **What's new moves out of the frame's blocking path.** Since #575, `<WhatsNew />` and `WhatsNewVersionButton` read `?whats-new=` through nuqs (`useSearchParams`) and `getUnseen` with plain `useQuery`, and neither has a `Suspense`. Once the layout stops awaiting, either would pull the frame back to the `loading.tsx` spinner. `<WhatsNew />` goes in `ClientOnly` (its docstring already says it's browser-only). The version button renders its static version string, and the setter and unseen dot go behind a `Suspense` whose fallback is the same button, disabled. `WhatsNewMenuItem` mounts on open, so it's fine.
- **Lint rule: yes, inside the existing block.** Flat config replaces `no-restricted-imports` options per file (`eslint.config.mjs` ~l.286), so a new block would drop the Resend/`auth`/`authClient` restrictions for the files it matches. Instead, add `{ name: "@/client/auth-queries", importNames: ["useSession"], message: … }` to the existing authClient block's `paths`, widen that block's `files` to cover `src/hooks/**` if it doesn't already, and exempt `session-watcher.tsx` and `sign-out.tsx` with `// eslint-disable-next-line no-restricted-imports -- <reason>`. Delete `useUser()` once it has no callers. Update the `authClient.useSession` message, which currently points at plain `useSession()`, and the "Enforced by ESLint" line in `docs/conventions-checklist.md`.
- **`teams/[slug]` keeps awaiting `requireTeam`** and passes `OrganizationProvider` an already-resolved promise, as the spike did. It does render `ScopeShell`. Converting it, together with its three module gates, belongs to #487 (rollout step 4).
- **Nested layouts that await stay as they are:** `orgs/[slug]/notes` (and so `Notes_ModuleGate`), `user/notes`, `system/admin`, `playground` and `system/scratch`. They sit below the shell, so the frame still paints and only their page area waits. Their conversion is step 3.
- **Which module gates become siblings:** `admin` (as in the spike), `d4h`, `d4h-i3`, `skill-package-builder` and `D4HNag_ModuleGate`. Every page under those either checks `isOrganizationModuleUsable` on the server or the module is `alwaysOn`, so a browser-only gate adds no gap. **Skill Track's gate stays a wrapper:** none of its 20 pages checks on the server, so a sibling gate would render (and prefetch) a disabled module's page, then flip to the error after hydration. It becomes a sibling in step 3, when its loaders gain the server check.
- **`(wrapper)/loading.tsx` stays.** Re-checking it is step 4 (§8).
- **`prefetch`'s `afterConnection`** is not touched here. The retest is a separate item (§8).
- **The impersonation banner** shifting the frame once, when the current user resolves, is accepted (§3.4).

## Tasks

### Group A1 — current user and session readers

- [x] **1. `fetchQuery` maps UNAUTHORIZED to the sign-in redirect** — feat(trpc): map UNAUTHORIZED in fetchQuery to the sign-in redirect
  - **Files:** `src/trpc/server.tsx`, plus a small helper module and its test (for example `src/trpc/trpc-error-interrupts.ts`).
  - **Do:** wherever `fetchQuery` maps a tRPC `NOT_FOUND`/`FORBIDDEN` error to `notFound()`/`forbidden()`, map `UNAUTHORIZED` to the same redirect `requireSession()` uses (review §3.4 and §5.6). Extract the TRPCError → interrupt mapping into the helper, so the test doesn't import `server.tsx`, which drags in `routers/_app`, auth and prisma (`.claude/rules/testing.md`). Spike: the `src/trpc/server.tsx` hunks of `3cf2e60e`/`18a14b00`. Ignore the `HydrateAfter`/`loadOrganization` code, which was dropped.
  - **Done when:** the helper test covers NOT_FOUND, FORBIDDEN, UNAUTHORIZED and a passthrough error. `npm run check` passes.

- [x] **2. Session readers read with suspense; `useCurrentUser()`; lint rule** — feat(auth): session readers read with suspense; useCurrentUser()
  - **Files:** `src/hooks/use-current-user.tsx` (new, the hook only for now), `src/client/auth-queries.ts`, `src/components/nav/scope-switcher.tsx` (its session read only), `src/components/nav/user-menu.tsx`, `src/modules/system-admin/components/impersonation-banner.tsx`, `src/modules/user-dashboard/components/org-selector.tsx` and `signed-in-as.tsx`, `src/hooks/use-is-system-admin.ts`, `src/modules/user-settings/components/user-account-settings.tsx` and `change-password.tsx`, `src/modules/d4h-i3/components/form-shared.tsx`, `src/modules/org-admin/components/users/user-content.tsx`, `src/modules/system-admin/components/users/user-actions-menu.tsx` (+ test), `src/components/teams/team-access-card.tsx`, the notes content components that use the current user, `eslint.config.mjs`, `docs/conventions-checklist.md`.
  - **Do:** move every session reader except `SessionWatcher` and `SignOut` to `useSuspenseQuery(sessionQueryOptions())` or a new `useCurrentUser()` (the user alone). That includes the suspense readers that bypass `sessionQueryOptions()` (they lose its `staleTime`). Keep I3 `UserNameFieldValue`'s skeleton and warning, now through `Suspense` plus an error boundary (spike `dbff371b`). Audit with `git grep -n "useSession()\|useUser()\|user.getSession.queryOptions" src`. Add the lint rule as Decisions describes. Spike: `dbff371b` and `3d07ad0e` (the readers), plus `3cf2e60e`/`89d999ed` for the `useUser` → `useCurrentUser` callers. On `integration` the session is still fetched and hydrated at the top, so these readers find data and don't suspend.
  - **Done when:** plain `useSession()` is called only in `session-watcher.tsx` and `sign-out.tsx`, and `user.getSession.queryOptions` appears only in `auth-queries.ts` and the layout. Lint fails on a new plain `useSession()` elsewhere (check by hand, then revert), and the existing Resend/auth restrictions still fire on a file under `src/hooks/`. `npm run check` passes.

- [x] **3. The authenticated layout passes the current user as a promise** — feat(auth): authenticated layout passes the current user as a promise
  - **Files:** `src/app/(wrapper)/(authenticated)/layout.tsx`, `src/hooks/use-current-user.tsx` (add `CurrentUserProvider`), `src/hooks/use-preferences.tsx`, `src/components/whats-new/whats-new.tsx` (or its call site), and the stale comments named under Do.
  - **Do:** review §4.1.
    - `resolveCurrentUser()` returns `{ session, settings }` from the two `fetchQuery`s, unawaited. `CurrentUserProvider` starts both queries pending with `usePrefetchQuery`, with the promise as the query function and `retry: false`.
    - `<SessionGate>` (`requireSession()`, renders nothing) goes in its own `Suspense`. So do `SessionWatcher` and `ImpersonationBanner`.
    - `TimeZoneAutoDetect` and `<WhatsNew />` go in `ClientOnly`.
    - Remove `instant = false` and the top-level awaits. `resolveUserModuleFlags()` moves into an async hole around `ScopeSidebar_Modules`.
    - **Until task 7,** keep the shared sidebar exactly as it is: the `listMemberships`/`listTeamGrants` prefetches, and the sidebar (at least the `ScopeSwitcher` `Suspense`) inside `HydrateClient`. Otherwise `ScopeSwitcher`'s `useSuspenseQueries` fetches through the client link during SSR. The session key is safe: `CurrentUserProvider` creates it pending, and `HydrationBoundary` defers its copy.
    - Spike: `3cf2e60e`, `f064b624`, `89d999ed`, `3d07ad0e`.
    - Rewrite the comments that explain the old awaits: the layout's own, `sessionQueryOptions`'s, `useIsSystemAdmin`'s, `resolveUserModuleFlags`'s, `user/notes/layout.tsx`'s ("having already run in the authenticated layout"), and `(wrapper)/loading.tsx`'s mention of `instant = false`.
  - **Done when:** the layout has no top-level `await`. `/user/settings/account`, an org page, a team page and a playground page load in dev with no hydration warning and no "called during the server render" error (`avut-test-in-browser`). The production check builds. The frame is still behind `HydrateClient` here, so the sidebar isn't expected in the shell yet. `npm run check` passes.

### Group A2 — the org context as a promise

- [x] **4. Org and team layouts pass the org context as a promise; `useOrganization()` seeds with `initialData`** — feat(org): org and team layouts pass the org context as a promise
  - **Files:** `src/hooks/use-organization.tsx`, `src/app/(wrapper)/(authenticated)/orgs/[slug]/layout.tsx`, `src/app/(wrapper)/(authenticated)/teams/[slug]/layout.tsx`.
  - **Do:** review §4.3.
    - `resolveOrganizationContext(params)` returns `{ organization, settings, roles, moduleFlags }` (`requireOrganization` plus `connection().then(resolveModuleFlags)`).
    - `OrganizationProvider` takes `context: Promise<…>`. `useOrganization()` does `use(promise)`, then its three `useSuspenseQueries` with the values as `initialData`.
    - The org layout drops its `setQueryData`/`HydrateClient`. The team layout keeps `await requireTeam` and passes `Promise.resolve(...)`.
    - **§3.2 audit:** the only readers of the three org keys outside `useOrganization()` are `AdminModule_Settings_Content` and `AdminModule_UpdateOrganization_Form`. Both run after a `useOrganization()` call that seeds the key first. Record that in the commit body, along with anything new the re-check finds. `system-admin`'s org settings sit outside `OrganizationProvider`.
    - Spike: `18a14b00`, the `use-organization.tsx` hunk of `4d65d175`, `3d07ad0e`.
  - **Done when:** the org layout has no top-level `await`. These load cleanly in dev: org dashboard, Personnel, Organization Settings (view and `?action=update`), a team page under `/teams/[slug]`, a playground page, an unknown org slug (404 panel) and a non-member org. The production check builds. `npm run check` passes.

- [x] **5. Module gates as siblings** — feat(org): module gates render beside the page
  - **Files:** `orgs/[slug]/{admin,d4h,d4h-i3,skill-package-builder}/layout.tsx`, `src/modules/d4h-nag/components/d4h-nag-module-gate.tsx` (and its use in `d4h-nag/layout.tsx`).
  - **Do:** review §4.3, "Module gate layouts". Follow the spike's `orgs/[slug]/admin/layout.tsx`: each gate renders as a browser-only sibling of `children` and throws `NotEnabledError` into the segment's `error.tsx` when the module is off, so it doesn't hold the page back on the org promise. Skill Track, Notes and the team gates stay wrappers (Decisions). Add a comment at each that says why and which step converts it.
  - **Done when:** with D4H, I3 or Skill Package Builder turned off in org settings, a page of that module shows the not-enabled error inside the frame. With it on, the page renders as before. `npm run check` passes.

### Group B — the frame (visual)

- [x] **6. Static navbar** · `visual` — feat(nav): static navbar
  - **Files:** `src/components/nav/app-navbar.tsx`, `notifications-menu.tsx`, `user-menu.tsx`, `src/components/docs/help-button.tsx`.
  - **Do:** review §4.4. Spike: `48fa3e1c`, plus the `user-menu.tsx` hunks of `89d999ed`/`3d07ad0e`.
    - The bell and the user-menu trigger are static. Only the unread dot (`ClientOnly`) and the identity row read data.
    - The dropdowns' and the popover's contents mount when opened.
    - Help is always present. It shows as `PageHelpButton_Disabled` (same size and place) where a page has no help card, and while `usePathname()` suspends.
  - **Done when:** on a hard load nothing in the navbar shifts, Help shows disabled on a page with no card, and the menus work. `npm run check` passes.

- [x] **7a. `ScopeSwitcher` takes its scope as a prop and loads destinations on open** — feat(nav): scope switcher takes its scope as a prop and loads destinations on open
  - **Files:** `src/components/nav/scope-switcher.tsx`, its callers.
  - **Do:** the `scope-switcher.tsx` part of spike `4d65d175`. A `current: ScopeSwitcherCurrent` prop replaces the path-derived scope. The trigger is static, and only its label may wait. Memberships and team grants load when the dropdown opens, prefetched on hover or focus. Until 7b, the shared sidebar passes `current` from the path, as it does now.
  - **Done when:** switching between org, team, user and system scopes works as before. `npm run check` passes.

- [x] **7b. `ScopeShell` per scope; `SidebarPortal` deleted** · `visual` — feat(nav): each scope renders its own frame; SidebarPortal deleted
  - **Files:** `src/components/nav/scope-shell.tsx` (new), `sidebar-menu-boundary.tsx` (new), `sidebar-portal.tsx` (deleted), `scope-sidebar-modules.tsx`, `org-sidebar-modules.tsx`, `team-sidebar-modules.tsx`, `src/components/whats-new/whats-new-button.tsx`, `src/components/blocks/std.tsx` (docstring), `src/app/(wrapper)/(authenticated)/layout.tsx`, `orgs/[slug]/layout.tsx`, `teams/[slug]/layout.tsx`, `user/layout.tsx` (new), `system/layout.tsx` (new), `AGENTS.md`.
  - **Do:** review §4.2. Spike: `4d65d175`, and `c6820571` for `SidebarMenuBoundary`, which shows "Couldn't load the menu."
    - The authenticated layout loses the sidebar, `Std.SidebarInset`, the portal, its `HydrateClient` and the membership prefetches. The other readers of those two queries prefetch on their own pages.
    - The user menu sits behind a hole for `resolveUserModuleFlags()`.
    - `team-sidebar-modules.tsx` has changed since the spike (team D4H/I3 entries): keep `integration`'s items.
    - The version button: as Decisions describes.
    - Removing this `HydrateClient` removes the second copy of the current user's queries. A `router.refresh()` must still reach the cache through `CurrentUserProvider` picking up a new promise (group A1 review fix). Check it: change a preference or the display name, then confirm the navbar and dates update.
    - The new layouts need regenerated route types for `LayoutProps<"/user">`; `npm run check` does that.
    - Update the `Std` docstring, the docstrings that mention `SidebarPortal`, and `AGENTS.md`'s `Std` row and "Typical page layout" paragraph ("the authenticated layout renders the one navbar … and `Std.SidebarInset`").
  - **Done when:**
    - In dev, all four scopes show their sidebar and navbar, scope switching works, and the sidebar's open state survives a switch.
    - An unknown org shows the 404 panel inside the frame, with the menu notice.
    - `git grep -n SidebarPortal src` is empty.
    - **Production check:** the build passes, and the HTML for a hard load of an org page and of `/user` contains the sidebar (switcher trigger, version button) and the navbar before any streamed content.
    - `npm run check` passes.

  **Review group B ends here → visual checkpoint.**

### Group C — developer docs

- [x] **8. Pattern docs follow the new shape** — docs(nav): pattern docs follow the promise-passing layouts · `mechanical`
  - **Files:** `docs/patterns/route-access-control.md`, `docs/patterns/detail-page-data-fetching.md`, the `src/hooks/use-organization.tsx` and `use-current-user.tsx` docstrings.
  - **Do:** carry over the pattern-doc edits from `docs/static-frames-spike` (`git diff integration...docs/static-frames-spike -- docs/patterns`), limited to what this branch makes true:
    - Layouts no longer await.
    - The current user and the org come from promises.
    - Readers of the current user use suspense.
    - Every reader of the org's keys goes through `useOrganization()`.

    Leave the "page = frame + loader" guidance for step 3, apart from one line saying unconverted pages fall back to their `loading.tsx` inside the frame. Don't add the review doc itself.

  - **Done when:** no doc or comment says the authenticated or org layout awaits or hydrates the session or the org (`git grep -n "authenticated layout" docs src AGENTS.md`). `npm run check` passes.

## Docs impact

The Help button now shows on every page, disabled where the page has no help card. On a hard load or a link click, the sidebar and navbar appear at once, with the page's loading spinner below them. Guides that describe the navbar's Help button may want a line, and navbar screenshots of pages without help would show the disabled button.

## Out of scope

- Converting pages to frame plus loader, `export const instant = true`, retiring `loading.tsx` files, and the Skill Track and Notes gates (step 3)
- `partialPrefetching`, converting `teams/[slug]` and its gates, and `(wrapper)/loading.tsx` (step 4, #487)
- Per-org prerendering, and moving the org to pending queries (steps 5–6)
- Retesting `prefetch`'s `afterConnection` (§8)

## Parked

None yet.

## Review notes

- [x] **Group A1 (`eslint.config.mjs`):** the `useSession` restriction shares its block's `ignores`, which include `impersonation-banner.tsx`, and it doesn't catch `useQuery(sessionQueryOptions())`. Either add a `no-restricted-syntax` selector for `useQuery` called with `sessionQueryOptions()` / `trpc.user.getSession.queryOptions()`, or say in the config comment that it's a known gap.
- [x] **Group A1 (`src/modules/d4h-i3/components/form-shared.tsx`):** the `ErrorBoundary` around `UserNameFieldValue_Name` swallows Next interrupts (a redirect or 403) from the session query. Rethrow them from the fallback (`unstable_rethrow` or an `isNextRouterError` check).
- [x] **Group A2 (`src/hooks/use-organization.tsx`):** a `router.refresh()` no longer updates the org's three keys. The old layout's `HydrateClient` re-hydrated them; a new context promise only offers `initialData`, which is ignored once the key exists. Give `OrganizationProvider` the same new-promise effect as `CurrentUserProvider` (fb41b62e), keyed by the resolved org id, so changes made elsewhere arrive on refresh as they did on `integration`.
- [x] **Task 8:** `use-team.tsx`'s docstring ("Unlike `OrganizationProvider`, it carries the data itself rather than keying a query") is half stale.
- [x] **Group A2 (gate layouts):** the sibling gate is copied five times (`admin`, `d4h`, `d4h-i3`, `skill-package-builder` layouts and `D4HNag_ModuleGate`). Extract one shared `src/components/organization-module-gate.tsx` (`<OrganizationModuleGate moduleId message />`, carrying the `ClientOnly`/`Suspense` wrapper and the docstring), and render `{children}<OrganizationModuleGate … />` from each layout; delete `D4HNag_ModuleGate` if nothing else needs it.
- [x] **Group A2 (`teams/[slug]/{d4h,d4h-i3,skill-track}/layout.tsx`):** "never suspends" → "never waits on a fetch" (a `Promise.resolve` passed from a Server Component can still suspend briefly while its chunk streams).
- [x] **Group B (`scope-switcher.tsx`, `sidebar-menu-boundary.tsx`):** both `ErrorBoundary`s swallow a `NEXT_REDIRECT` rejection of the org promise (stale session, closed account). Use `fallbackRender` and rethrow redirect digests only; keep catching the 404. Also skip `console.error` in `SidebarMenuBoundary` for `NEXT_HTTP_ERROR_FALLBACK` digests.
- [x] **Group B (`scope-switcher.tsx`):** `ScopeSwitcher_Destinations` has no error boundary; a failed `listMemberships`/`listTeamGrants` on open escapes to the root `error.tsx` and loses the frame. Wrap it in an `ErrorBoundary` with a "Couldn't load" item and a retry (`QueryErrorResetBoundary`).
- [x] **Group B (`notifications-menu.tsx`):** the sr-only "(N unread)" needs a leading space (`{" "}`).
- [x] **Group B (`app-navbar.tsx`, `help-button.tsx`):** comments should say Help also falls back because its `?help=` setter reads `useSearchParams()`, on every route during prerender.
- [x] **Group B (`use-current-user.tsx`):** "nothing else hydrates the two keys" → the provider doesn't rely on other hydration (page-level `HydrateClient`s can still dehydrate them).
- [x] **Task 8:** `docs/patterns/detail-page-data-fetching.md` ~l.102 still says the authenticated layout renders `Std.SidebarInset` and the navbar.
- [x] **Task 8:** `orgs/[slug]/loading.tsx`'s comment still describes the org layout's "blocking `requireOrganization` call" (stale since task 4).
