# Pattern: route access control

Who may open a page under `(authenticated)`, and where that is enforced. Read this before writing a page, layout or `generateMetadata` that reads data, and before moving a layout's session or org read behind a `<Suspense>` boundary.

---

## The rule

**Every read is checked where it happens.** For almost all data, that's the tRPC procedure: `organizationProcedure({ ... })` names the permission, and it runs on every call, server prefetch and client fetch alike. A page doesn't repeat the check.

A page, layout or `generateMetadata` that reads data **outside tRPC** (Prisma, a `src/server` helper, a D4H client) is its own data layer. It needs its own check, right next to the read, requiring the same permission the equivalent procedure would.

Team pages (`/teams/[slug]`) are gated **on entry only**. `requireTeam(slug)` lets the caller in when the team is Active and they hold a `TeamUser` grant on it; every team page's loader awaits it first, and the team layout passes it down unawaited. The pages get the team itself from `requireTeam` (through `TeamProvider`), and read everything else through the ordinary org procedures (`teams.listTeamMemberships`, …) with the team's `organizationId` and `teamId`, and those check the caller's org roles, not the grant. So the grant isn't a data boundary: a member who can view teams can read any team's data through those procedures, in or out of team scope.

The org scope (`/orgs/[slug]`) is gated on entry the same way. `requireOrganization(slug)`, which the org layout calls and every org page either calls (directly or through `isOrganizationModuleUsable`) or reads through the layout's promise before rendering anything, gives a 404 unless the caller is a member holding `organization: ["view"]` (#528). `member`, `i3-editor` and `skills-assessor` don't hold it: their work is in team scope. It too keeps people out of the pages, not away from the data: the org procedures check org roles, never `organization: ["view"]`, because team pages call them too. Don't add it to a procedure as a membership check.

Route access is otherwise coarse, on purpose. A member can load the URL of any page in their org. If they lack the permission behind its data, the page shows "Not permitted" instead of the data.

---

## Layouts aren't guards

Three layouts do the entry checks, and the system-admin pages do their own. None of the layouts waits for its check:

| Where                        | Calls                       | Effect on a full page load                                                                                                                                                                                      |
| ---------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `(authenticated)/layout.tsx` | `requireSession()`          | Not awaited: a session-gate hole and the current user's context promise each call it. Without a session, a redirect to sign-in (the proxy 307s a missing cookie)                                                |
| `orgs/[slug]/layout.tsx`     | `requireOrganization(slug)` | Not awaited: runs inside the org's context promise, which `useOrganization()` unwraps (org, settings, roles). A non-member, or a member without `organization: ["view"]`, gets the org's 404 panel in the frame |
| `teams/[slug]/layout.tsx`    | `requireTeam(slug)`         | Not awaited: runs inside the team's context promise, which `useTeam()` unwraps. Each page's loader awaits it first too. A team that isn't Active or granted gets the team's 404 panel in the frame              |
| `system/admin/**/page.tsx`   | `requireSystemAdmin()`      | Each page's loader awaits it first, inside its `<Suspense>`, and so does its `generateMetadata`. A non-admin gets the system scope's Forbidden panel in the frame, in place of the page's skeleton              |

The three layouts render their frame (sidebar, navbar) straight away, so the status is 200 once the shell has streamed, and the response to a failed check arrives inside it: a client-side redirect, or the `not-found.tsx` panel. A promise's rejection reaches whichever component unwraps it, so the sidebar's menu, which sits above the org's `not-found.tsx`, has its own error boundary and shows "Couldn't load the menu." Module gates (`NotEnabledError`) are browser-only siblings of `children` in the module layouts (`OrganizationModuleGate`), so they show the org's `error.tsx` panel once the settings load.

They give the right response on a full page load and load what the shell needs. They don't protect the pages below them, because a layout doesn't run again on client-side navigation. From Next's authentication guide (`node_modules/next/dist/docs/01-app/02-guides/authentication.md`):

> Due to Partial Rendering, be cautious when doing checks in Layouts as these don't re-render on navigation, meaning the user session won't be checked on every route change. … you should do the checks close to your data source.

So never rely on an ancestor layout to protect a read. It follows that a layout's session or org read may move behind `<Suspense>` without opening a hole, provided every direct read still checks for itself.

---

## Pages

A typical org page gets the org from `getOrganizationBySlug(slug)` and fetches through tRPC:

```tsx
const organization = await getOrganizationBySlug(slug);
prefetch(trpc.teams.listTeams.queryOptions({ organizationId: organization.id }));
```

`getOrganizationBySlug` checks nothing. It turns the slug into the org's id and name, which every procedure then checks against the caller. Don't add `requireOrganizationWith` to a page to get a Forbidden screen sooner; the procedure already produces one:

- **`fetchQuery`** (awaited, e.g. in `generateMetadata`) turns a procedure's FORBIDDEN or NOT_FOUND into `forbidden()` or `notFound()`. The `forbidden.tsx` and `not-found.tsx` beside each scope's `error.tsx` (`orgs/[slug]`, `teams/[slug]`, `system`, `user`) show the panel inside the Sidebar/NavBar.
- **`prefetch`** (fire-and-forget) rejects on the server, and React Query hands the client a redacted error. The client retries, the retry gets the real FORBIDDEN, and `error.tsx` shows the same panel through `describeError`.

The `prefetch` path costs a user without permission one extra failed request and a retry delay of about a second. In development the server also logs "A query that was dehydrated as pending ended up rejecting" once per query. That's accepted: it only happens to someone opening a page they can't use, and it keeps the procedure the one place each permission is declared.

Client Component pages (`"use client"`) can't hold a server check at all. They fetch through tRPC like everything else.

`generateMetadata` follows the same rule: `getOrganizationBySlug` plus `fetchQuery`. Avoid a `require…` call there: it can redirect, which `generateMetadata` mustn't do (see the comment in `orgs/[slug]/layout.tsx`). The team layout does the same with `getTeamBySlug(slug)` (`src/server/cache/team.ts`): a cached lookup that checks nothing. The entry gate is `requireTeam`, which every team page's loader awaits first. A team page's `generateMetadata` that reads a record checks `getTeamAccess(slug)` (`src/server/team-access.ts`) first instead: the same check without the throws, which returns `null` for a refused viewer, so their title names no record.

---

## When a page needs its own check

When it reads data outside tRPC. Put the check next to the read, with the permission the matching procedure requires. Current cases:

- The D4H access token pages under `admin/d4h-access-tokens/[token_id]/` that call `getD4HFetchClient` (`whoami`, `organisation`, `members`, `equipment-{categories,kinds,items,locations}`) read D4H with the organization's credential: `requireOrganizationWith(slug, { organization: ["update"] })`. The token list, create, detail and history pages read through tRPC and have no check of their own.
- `d4h-today` looks up the viewer's own personal D4H token to decide what to show: `requireOrganization(slug)`. Its D4H data comes through `d4hApi.myActivitiesToday`. The D4H browser pages under `d4h/` read only through `d4hApi` and have no check of their own.

---

## Known and accepted

- **Org name by slug.** `getOrganizationBySlug` in `orgs/[slug]/layout.tsx`'s `generateMetadata` can put an org's name in the tab title for any signed-in user who knows its slug.
- **Team name by slug.** `getTeamBySlug` in `teams/[slug]/layout.tsx`'s `generateMetadata` can put a team's name in the tab title for any signed-in user who knows its slug, granted or not, and whatever the team's status.
- **`system/admin` pages call `requireSystemAdmin()` themselves,** first in each loader and in `generateMetadata`, although they read only through `systemAdminProcedure`. With no blocking layout above them, those calls are the system scope's entry gate, like `requireTeam` for team pages: they keep a non-admin from seeing a page, the index's static links included. The `generateMetadata` call goes against the rule above, and is accepted. Don't copy it into new org-scoped pages.

---

## Related

- [`protect-permission-gating.md`](protect-permission-gating.md): `<Protect>` hides controls. It's cosmetic; the procedure is still the check.
- [`detail-page-data-fetching.md`](detail-page-data-fetching.md): the `fetchQuery`-in-`generateMetadata`, `prefetch`-in-the-page shape.
