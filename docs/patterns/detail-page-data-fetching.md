# Pattern: entity detail pages (id-keyed, dynamic title)

How `/orgs/[slug]/admin/teams/[team_id]` and `/orgs/[slug]/admin/personnel/[person_id]`
fetch and render data. Use this for any route that shows a single record by id, needs
that record's name in `generateMetadata`, and has update mutations that should be
reflected on screen without a full navigation.

---

## Problem this replaces

The original shape had `page.tsx` `fetchQuery` the entity once, share it between
`generateMetadata` and the page body via a helper, and pass it down to `content.tsx` as
a prop. That works for the title, but it means the rendered page is a server snapshot:
a mutation's `onSuccess` had to both write the query cache (for anything reading via
`useQuery`/`useSuspenseQuery` elsewhere) _and_ call `router.refresh()` to get the
server-rendered prop to update — two invalidation paths doing the same job.

The pattern below fetches the title-critical data once (in `generateMetadata`), and
lets the client own the query for everything the page renders, including that same
entity. A mutation only needs to write/invalidate the query cache; the render updates
on its own.

---

## File layout

```
src/app/(wrapper)/(authenticated)/orgs/[slug]/admin/teams/[team_id]/page.tsx   # route shell only
src/modules/org-admin/components/teams/team-content.tsx                         # "use client", all rendering
```

The route folder holds only `page.tsx`. The content component lives in its module, under
`src/modules/<module-id>/components/<domain>/` (AGENTS.md → Modules), named
`<entity>-content.tsx`, alongside the other components for that domain (menus, dialogs,
cards) — not in the route folder. This mirrors where every other page-specific
component for a domain already lives, and means the route folder stays a thin routing
artifact.

---

## `page.tsx`: frame plus loader

`page.tsx` is split in two. The **frame** renders synchronously, so it's part of the
prerendered shell and of every `<Link>` prefetch: a click paints it at once. The **loader**
is an async Server Component inside the frame's `<Suspense>`, and does everything that
needs the request: `params`, the org's id, the data.

```tsx
type Props = PageProps<"/orgs/[slug]/admin/teams/[team_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slug, team_id } = await props.params;
  const teamId = TeamId.parse(team_id) ?? notFound();
  const organization = await getOrganizationBySlug(slug);

  const team = await fetchQuery(
    trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
  );

  return { title: `${team.name} ${TITLE_SEPARATOR} Teams` };
}

export default function AdminModule_Team_Page(props: Props) {
  return (
    <DrilldownTransition>
      <Std.Page>
        <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={1} />}>
          <TeamLoader params={props.params} />
        </Suspense>
      </Std.Page>
    </DrilldownTransition>
  );
}

/** Loads what the page always shows. The Users section is gated, so it loads in the browser. */
async function TeamLoader({ params }: Pick<Props, "params">) {
  const { slug, team_id } = await params;
  const teamId = TeamId.parse(team_id) ?? notFound();
  const organization = await getOrganizationBySlug(slug);

  await fetchQuery(trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }));
  prefetch(
    trpc.teams.listTeamMemberships.queryOptions({ organizationId: organization.id, teamId }),
  );

  return (
    <HydrateClient>
      <AdminModule_Team_Content teamId={teamId} />
    </HydrateClient>
  );
}
```

A list page is the same with `SaratogaList_Skeleton title="Personnel"` and a loader that
only `prefetch`es (`admin/personnel/page.tsx`). An index page keeps `Std.IndexPage` and its
title in the frame and puts the links in the hole behind `IndexListSkeleton`, since they
need the slug and most are gated (`admin/page.tsx`).

The rules:

- **The frame awaits nothing.** Not `params`, not `getOrganizationBySlug`. It passes
  `props.params` to the loader unresolved. Anything that reads `params` or the request
  outside the `<Suspense>` ties the shell to one URL, and dev's instant-navigation
  insight flags it.
- **The fallback is shaped like the page,** so the swap moves nothing:
  `SaratogaDetail_Skeleton` (trail, title, columns of cards) or `SaratogaList_Skeleton`
  (title, search row, rows), from `blocks/saratoga-skeleton.tsx`. Pass `title` when the
  page's `<h1>` is static, so it paints with the frame. Never a spinner.
- **Read an id from `params` with `<Model>Id.parse(value) ?? notFound()`,** in
  `generateMetadata` and the loader alike. A malformed id is a missing record, and
  `notFound()` is allowed in `generateMetadata`. A throw there (a `ZodError`) surfaces as a
  bare React error in production.
- **The loader awaits the primary record with `fetchQuery`,** so NOT_FOUND/FORBIDDEN
  become the not-found and Forbidden panels inside the frame. It shares the request-scoped
  query client with `generateMetadata`'s identical call, so that's one round trip. Other
  data the page always shows is `prefetch`ed, not awaited.
- **Both `trpc` calls are the `@/trpc/server` one** — it calls the router in-process,
  preserving the request's session. The `@/trpc/client` one fails every call during a
  server render, so a client component's `useSuspenseQuery` renders on the server only
  from data the loader fetched.
- **No permission check in the loader.** `getOrganizationBySlug` only resolves the org's
  id; each procedure checks the caller. See
  [`route-access-control.md`](route-access-control.md).
- **The one exception is the team entry gate: a team page's loader awaits
  `requireTeam(slug)` first,** before any prefetch. The team layout doesn't wait for it, so
  that call is what keeps a viewer without a grant from seeing the page's content: they get
  the team's not-found panel in the frame instead. The page's
  `generateMetadata` uses `getTeamAccess` instead (`requireTeam` without the throws, since
  metadata must not redirect) and returns `{}` when it's `null`.
- **The loader never fetches context.** The current user's session and preferences come
  from the authenticated layout's promise, read with suspense (`useCurrentUser()`,
  `useSuspenseQuery`), never plain `useSession()`, which renders its pending state on the
  server and mismatches on hydration. The org (`useOrganization()`) comes from the org
  layout's promise; every reader of the org's keys goes through `useOrganization()`.
- **Gated secondary data isn't prefetched,** whether it's gated by a permission (a card
  behind `<Protect>`) or by a search param (an `?action=` dialog's body). Wrap it in
  `ClientSuspense` (`components/client-only.tsx`) with a fallback of its shape, and it
  fetches in the browser (the team page's Users section, the team dashboard's cards).
  Copying the permission into the loader to prefetch it would leave two declarations to
  keep in step. The exception is gated data the page can't load on its own: rows and tab
  counts in the one list (the Users lists' invitations), or a value read with plain
  `useQuery` (the person page's linked user). There the loader keeps a role-gated fetch,
  with a comment saying why.
- **`HydrateClient` comes last,** wrapping the content. It dehydrates in its own body, so
  a `prefetch` started below it misses the snapshot. A loader with nothing to prefetch
  needs none.
- **Opt the page into validation** with `export const instant = true`, so dev flags a
  regression.
- **A page with no request-time part of its own** (`admin/scripts`, a form that reads only
  `useOrganization()`) renders a `<DynamicMarker />` in its frame. Otherwise its scope
  layout's `generateMetadata`, which reads `params`, blocks the navigation.
- **Retire the module's `loading.tsx`** once every page under it is converted: each page's
  own fallback replaces it.
- **The frame keeps `DrilldownTransition`** outside `Std.Page`, where the page had it.

### Variant: Hermes record pages

A record page in a `Hermes` layout (a note, its History) has no frame: no `<Suspense>`
and no `instant`. A fallback under `Hermes.Detail` would be what the record-switch
crossfade fades to, so the page awaits its record directly (the same `fetchQuery`,
prefetches and `HydrateClient` last) and switching records holds the old one until the
new one is ready. The boundary goes in the route's `layout.tsx` instead, around all of
`Hermes.Root`, with a two-pane skeleton as its fallback; that covers a hard load. The
layout's `HydrateClient` passes `queryKeys` with the list's key: the record page renders in
parallel, so its `getNote` may still be in flight there, and a missing record's would
otherwise dehydrate as pending and reject on the client. A
`not-found.tsx` beside the layout shows a missing record in the detail pane, with the
list still beside it. See `blocks/hermes.tsx`.

### Variant: reports and matrices

The skill-track reports (`skill-track/reports/*`) and the I3 bundle matrix are ordinary
Saratoga pages inside `Std.Page`. A matrix goes in `Glorious.Preview` below the
header. If it's narrow enough for the page, it shows there whole and the page scrolls it; if
not, the page shows its corner, and the button over it opens the matrix full screen
(`?view=full`), where it scrolls both ways. In a converted page this is the loader's
return value, behind a `SaratogaList_Skeleton` with the report's title; `Std.Page` stays in
the frame around the `<Suspense>`, as on any other page.

```tsx
// the loader's return value
<HydrateClient>
  <SkillTrack_SkillMatrixReport
    syntheticChecksEnabled={syntheticChecksEnabled}
    breadcrumbs={[
      { label: "Skills Reports", href: route("/orgs/[slug]/skill-track/reports", { slug }) },
    ]}
  />
</HydrateClient>
```

The reports' trail is static (their scope comes from a `?…=` search param, not a path
segment), so `page.tsx` passes it as a `breadcrumbs` prop and the report renders it with
`Saratoga.Breadcrumbs` in **every** branch (the scope picker and the report). A component that
reads the record its trail names (the I3 bundle matrix names its bundle) builds the trail
itself instead.

---

## `<entity>-content.tsx`

```tsx
"use client";

export function AdminModule_Team_Content({ teamId }: { teamId: TeamId }) {
  const organization = useOrganization();

  const { data: team } = useSuspenseQuery(
    trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
  );

  return (
    <Saratoga.Root>
      <Saratoga.Breadcrumbs
        items={[
          { label: "Teams", href: route("/orgs/[slug]/admin/teams", { slug: organization.slug }) },
        ]}
      />
      <Saratoga.Header>
        <Saratoga.Title>{team.name}</Saratoga.Title>
        {/* ... */}
      </Saratoga.Header>
      {/* ... */}
    </Saratoga.Root>
  );
}
```

Key points:

- **Reads everything via `useSuspenseQuery`** (or `useSuspenseQueries` for more than
  one — see the personnel page, which combines `getPerson` and `getLinkedUser`). No
  props carry entity data in; only the id(s) needed to build the query key.
- **Renders only the page body**, starting at `Saratoga.Root`: no `Std.Page`
  (that's `page.tsx`'s) and no navbar (that's the layout's).
- **Owns the trail.** `Saratoga.Breadcrumbs` comes first inside `Saratoga.Root`. When the
  trail names a fetched record (the record's name on its History page), it's read from
  the same `useSuspenseQuery` call as everything else on the page, so a cache write
  updates it along with the rest of the content. The suspense point is at the top of this
  component, before any JSX is produced, so the whole body, trail included, suspends
  together, and `Std.Page`'s boundary in `page.tsx` catches it.
- Organization id and slug come from `useOrganization()`, not from props — `page.tsx`
  only passes the route param(s) it can't get any other way (e.g. `teamId`).

---

## Page shell: `Std.Page` and the trail

How a page that rendered its own navbar (the old `Navbar` member of `Std`, since removed,
written `<Navbar …>` in the "before" snippets below) was converted to the current shape.
Every page is converted now; the steps stay as a reference for the shape.
Apply it to the page **and** to the content, list and Glorious components it renders.

1. **Delete the navbar.** Remove the navbar element, wherever it's rendered (`page.tsx`
   or a component), and any `<>…</>` fragment it leaves around a single child.
2. **Build the trail from its `breadcrumbs`.** The trail is the record hierarchy above
   the page: today's `breadcrumbs` **minus the first entry** (the module, such as
   "Admin", "Skill Track", "D4H" or "System Admin", which the sidebar already shows)
   **and minus the last** (the page itself, which its `<h1>` already names). So a person
   shows `Personnel`, a person's History `Personnel › Aaron Gray`, a session's By Person
   page `Skill Check Sessions › Session #2`. Every crumb is a link, labelled with the `<h1>` of the page it links to (the list page's heading, e.g. "Skill Check Sessions", "I3 Bundles"), so for each remaining entry that
   is a bare string or has no `href`:
   - "User Settings" (`d4h-access-token-content.tsx`, `organization-content.tsx`): drop
     it. There's no `/user/settings` page.
   - "Access Tokens": drop it. It would link to `/user/settings/d4h`, the same page as
     the `D4H` crumb before it.
   - Skill Package Builder "Groups" and "Skills" (the group and skill pages and their
     History pages): drop them. Neither has an index page.
   - Any other: drop it, and list it in your commit body.

   If nothing is left, the page is at its module's top level (a module root, or a module
   list like Personnel, Sessions or Teams) and has no trail: render no `Breadcrumbs`
   and pass no prop.

   **Retitle to fit the trail.** The trail names the parent records, so the `<h1>` says
   what this page is, not which record it belongs to:
   - A History page is titled "`<Record type>` History" ("Team History", "Person
     History", "Session History"), not "`<name>` — History".
   - A page that's one of a record's related items takes that item's own name, not its
     type.

   Exceptions are decided case by case and listed in the app-frame plan
   (`docs/plans/2026-11-21-app-frame.md` → Decisions). So far there is one: a note keeps
   its "Notes" crumb, the way back to the list on phones, where Hermes hides the list
   pane.

3. **Place the trail** by the page's shape (table below).
4. **Move `Std.Page` into `page.tsx`**, around the component that rendered it,
   and delete it from the component. A `page.tsx` that renders its own `Std.SidebarInset`
   (the playground pages) drops that too: the layout renders it. Hermes pages render no
   `Std.Page`, before or after.
5. **Tidy imports:** `Std` (unused in the component now, newly needed in `page.tsx`),
   `route` (often unused in an index or single-crumb `page.tsx` now), and
   `type SaratogaBreadcrumb` from `@/components/blocks/saratoga` where you add a prop.

| Page shape                                                               | Trail                                                                                                                                                                                                                             | `Std.Page`                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Content component owns `Saratoga.Root`                                   | `<Saratoga.Breadcrumbs items={[…]} />` first inside `Saratoga.Root`, in the content component                                                                                                                                     | `page.tsx`                                                              |
| List component owns `Saratoga.Root`; the trail is static                 | None for a top-level list. Otherwise the list component takes `breadcrumbs?: SaratogaBreadcrumb[]` and renders `{breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}` first inside `Saratoga.Root`; `page.tsx` passes it |
| List component owns `Saratoga.Root` and reads the record its trail names | `<Saratoga.Breadcrumbs items={[…]} />` first inside `Saratoga.Root`, in the list component, as for a content component                                                                                                            | `page.tsx`                                                              |
| History page                                                             | The `breadcrumbs` prop on `ObjectHistory`, ending with the record                                                                                                                                                                 | `page.tsx`                                                              |
| Report or matrix (`Glorious.Preview`)                                    | As for a list component: `Saratoga.Breadcrumbs`, a static trail arriving as a `breadcrumbs` prop from `page.tsx`                                                                                                                  | `page.tsx`                                                              |
| `Hermes` (notes)                                                         | Detail pane only, from `notesBreadcrumbs()` (`src/components/notes/notes-breadcrumbs.ts`); none on the list pane or the index route                                                                                               | none                                                                    |
| `Std.IndexPage`                                                          | None                                                                                                                                                                                                                              | `page.tsx` (unchanged)                                                  |
| No Saratoga header (a bare `Card`)                                       | `<Saratoga.Breadcrumbs items={…} className="mb-2" />` directly above the content                                                                                                                                                  | `page.tsx`                                                              |
| Playground                                                               | None                                                                                                                                                                                                                              | `page.tsx`                                                              |
| The `Std.Page` `className` depends on the data                           | As for the page's shape                                                                                                                                                                                                           | `page.tsx`, plain; the content renders an inner wrapper for that branch |

### Before/after: content component owns `Saratoga.Root`

Before (`person-content.tsx`):

```tsx
return (
  <>
    <Navbar
      breadcrumbs={[
        { label: "Admin", href: route("/orgs/[slug]/admin", { slug: organization.slug }) },
        {
          label: "Personnel",
          href: route("/orgs/[slug]/admin/personnel", { slug: organization.slug }),
        },
        person.name,
      ]}
    />
    <Std.Page>
      <Saratoga.Root>
        <Saratoga.Header>
          <Saratoga.Title>{person.name}</Saratoga.Title>
        </Saratoga.Header>
        {/* ... */}
      </Saratoga.Root>
    </Std.Page>
  </>
);
```

After:

```tsx
return (
  <Saratoga.Root>
    <Saratoga.Breadcrumbs
      items={[
        {
          label: "Personnel",
          href: route("/orgs/[slug]/admin/personnel", { slug: organization.slug }),
        },
      ]}
    />
    <Saratoga.Header>
      <Saratoga.Title>{person.name}</Saratoga.Title>
    </Saratoga.Header>
    {/* ... */}
  </Saratoga.Root>
);
```

and `page.tsx` goes from
`<HydrateClient><AdminModule_Person_Content personId={personId} /></HydrateClient>` to:

```tsx
<HydrateClient>
  <Std.Page>
    <AdminModule_Person_Content personId={personId} />
  </Std.Page>
</HydrateClient>
```

### Before/after: a list component

Before (`admin/personnel/page.tsx`):

```tsx
<HydrateClient>
  <>
    <Navbar
      breadcrumbs={[
        { label: "Admin", href: route("/orgs/[slug]/admin", { slug }) },
        { label: "Personnel", href: route("/orgs/[slug]/admin/personnel", { slug }) },
      ]}
    />
    <Std.Page>
      <AdminModule_Personnel_List organization={organization} />
    </Std.Page>
  </>
</HydrateClient>
```

After: Personnel is at the Admin module's top level, so once "Admin" (the module) and
"Personnel" (the page) go, nothing is left. The page has no trail, the list takes no
prop, and `route` drops out of `page.tsx`:

```tsx
<HydrateClient>
  <Std.Page>
    <AdminModule_Personnel_List organization={organization} />
  </Std.Page>
</HydrateClient>
```

A list **below** its module's top level does have a trail. When the trail is static,
the list component takes it as a prop, and `page.tsx` passes it:

```tsx
import { Saratoga, type SaratogaBreadcrumb } from "@/components/blocks/saratoga";

interface SomeListProps {
  /** The page's ancestors, shown above the title. */
  breadcrumbs?: SaratogaBreadcrumb[];
}

// ...
<Saratoga.Root>
  {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
  <Saratoga.Header>{/* ... */}</Saratoga.Header>
```

When the trail names a record the list reads anyway, the list builds it, as a content
component does. A team's members list (`team-members-list.tsx`) shows `Teams › <team>`:

```tsx
<Saratoga.Root>
  <Saratoga.Breadcrumbs
    items={[
      { label: "Teams", href: route("/orgs/[slug]/admin/teams", { slug: organization.slug }) },
      {
        label: team.name,
        href: route("/orgs/[slug]/admin/teams/[team_id]", {
          slug: organization.slug,
          team_id: teamId,
        }),
      },
    ]}
  />
  <Saratoga.Header>
    <Saratoga.Title>Members of {team.name}</Saratoga.Title>
```

A list component that renders more than one `Saratoga.Root` (an empty or error branch,
say) renders the trail in each.

### Before/after: a History page (`ObjectHistory`)

Before (`person-history-content.tsx`):

```tsx
<>
  <Navbar
    breadcrumbs={[
      { label: "Admin", href: route("/orgs/[slug]/admin", { slug: organization.slug }) },
      {
        label: "Personnel",
        href: route("/orgs/[slug]/admin/personnel", { slug: organization.slug }),
      },
      {
        label: person.name,
        href: route("/orgs/[slug]/admin/personnel/[person_id]", {
          slug: organization.slug,
          person_id: personId,
        }),
      },
      "History",
    ]}
  />
  <Std.Page>
    <ObjectHistory objectType="Person" objectId={personId} title={`${person.name} — History`} />
  </Std.Page>
</>
```

After (the first entry, "Admin", and the last, "History", go; the record stays as the
last ancestor):

```tsx
<ObjectHistory
  objectType="Person"
  objectId={personId}
  title={`${person.name} — History`}
  breadcrumbs={[
    {
      label: "Personnel",
      href: route("/orgs/[slug]/admin/personnel", { slug: organization.slug }),
    },
    {
      label: person.name,
      href: route("/orgs/[slug]/admin/personnel/[person_id]", {
        slug: organization.slug,
        person_id: personId,
      }),
    },
  ]}
/>
```

`page.tsx` then wraps the History content in `Std.Page`, as above. The
`scope="own"` (user-scope) form of `ObjectHistory` takes the same prop.

### Before/after: `Std.IndexPage`

An index page just drops its navbar (and the `route` import, if that was its only use):

```tsx
// Before
<>
  <Navbar breadcrumbs={["Admin"]} />
  <Std.Page>
    <Std.IndexPage title="Admin Module">{/* ... */}</Std.IndexPage>
  </Std.Page>
</>

// After
<>
  <Std.Page>
    <Std.IndexPage title="Admin Module">{/* ... */}</Std.IndexPage>
  </Std.Page>
</>
```

### A data-dependent `Std.Page` `className`

The two session recording pages rendered `<Std.Page className="flex">` only in
their approved branch, so the empty state centres in the scroll area. `page.tsx` can't
know which branch the content takes, so it renders a plain `Std.Page`, and in
that branch the content renders a full-height column, with the trail above the empty
state (`session-by-person-content.tsx`):

```tsx
if (isApproved) {
  return (
    // Fills the scroll area, so the empty state centres below the trail.
    <div className="flex min-h-full flex-col">
      <Saratoga.Root>{breadcrumbs}</Saratoga.Root>
      <SkillTrack_SessionApprovedEmpty sessionId={sessionId} />
    </div>
  );
}
```

Here `breadcrumbs` is the `<Saratoga.Breadcrumbs items={…} />` element, built once and
shared by both branches.

---

## Mutations

```tsx
const mutation = useMutation(
  trpc.teams.updateTeam.mutationOptions({
    meta: { effects: teamsEffects.updateTeam },
    async onSuccess() {
      toast.success("Team updated");
    },
  }),
);
```

```ts
// src/client/teams-effects.ts
export const teamsEffects = createEffects<"teams">()({
  updateTeam: (vars, { updated }) => [
    write(
      trpc.teams.getTeam.queryKey({ organizationId: vars.organizationId, teamId: vars.teamId }),
      updated,
    ),
    invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
  ],
});
```

- `meta.effects` (`src/trpc/mutation-effector.tsx`) replaces manual
  `queryClient.setQueryData`/`invalidateQueries` calls in `onSuccess` — declared once per
  procedure in `src/client/<domain>-effects.ts` via `createEffects<"router">()({...})`,
  not repeated at each call site.
- `write(queryKey, data)` writes the mutation's response straight into the cache the
  content component reads from — use it when the response _is_ the detail query's full
  new value (as `updateTeam`'s is here). No `router.refresh()` needed — `useSuspenseQuery`
  picks up the write on its own.
- `invalidate(filter)` covers queries the response can't fully determine, typically
  list-level ones (e.g. `listTeams` after an update that might affect a column shown in
  the list). If a mutation's response doesn't carry the full updated entity, `invalidate`
  the detail query too instead of (or alongside) `write`, so it refetches.

---

## When _not_ to use this

If a detail page's title doesn't need the entity's name (a static title is fine), skip
`generateMetadata`'s extra `fetchQuery` — see the "static/generic title" convention
used by list-style pages (e.g. `skill-track/packages/page.tsx`:
`` `Packages ${TITLE_SEPARATOR} Skill Track` ``). In that case the page body's
`prefetch` calls are the only server-side data touch needed.

## Pages that host `?action=` dialogs

Use this split (a server `page.tsx` and a `<entity>-content.tsx`) for any detail page that
hosts `?action=` dialogs. A client `page.tsx` that reads route params with
`use(props.params)` re-suspends whenever the search param changes and flashes
`PageLoadingSpinner` over the page each time a dialog opens or closes — see
[mutation-dialog.md](mutation-dialog.md#general-points).
