# Pattern: `EntityLink` entity-name links

`EntityLink` (`src/components/entity-links/entity-link.tsx`) is the standard way to render
an entity's name as a link to its detail page. It wraps `Link` in a shadcn `HoverCard`
(`src/components/ui/hover-card.tsx`) so hovering (or focusing) the name always confirms
what it links to before navigating — closing a gap where entity-name links used to exist
in several inconsistent styles (bare `<Link>`, `hover:underline`,
`underline-offset-2 hover:underline`) with no shared visual cue that they navigate anywhere.

Design discussed in #299.

---

## Use the wrapper, not `EntityLink` directly

`EntityLink` itself is a thin primitive — `{ href, title, type, children? }` — but callers
should reach for the per-entity wrapper in `src/components/entity-links/`, not `EntityLink`
directly:

| Entity                 | Wrapper                    | Prop                                                                               |
| ---------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| D4H Equipment Brand    | `D4HEquipmentBrandLink`    | `brand: D4HEquipmentBrandRef & Partial<Pick<D4HEquipmentBrand, "owner">>`          |
| D4H Equipment Category | `D4HEquipmentCategoryLink` | `category: D4HEquipmentCategoryRef & Partial<Pick<D4HEquipmentCategory, "owner">>` |
| D4H Equipment Item     | `D4HEquipmentItemLink`     | `item: D4HEquipmentItemRef`, optional `label` and `member`                         |
| D4H Equipment Model    | `D4HEquipmentModelLink`    | `model: D4HEquipmentModelRef & Partial<Pick<D4HEquipmentModel, "owner">>`          |
| D4H Equipment Type     | `D4HEquipmentTypeLink`     | `type: D4HEquipmentKindRef & Partial<Pick<D4HEquipmentKind, "owner">>`             |
| D4H Issued Type        | `D4HIssuedTypeLink`        | `type: D4HEquipmentKindRef`                                                        |
| D4H Member             | `D4HMemberLink`            | `member: Omit<D4HMemberRef, "name"> & { name: string \| null }`                    |
| D4H Team               | `D4HTeamLink`              | `team: D4HTeamRef`                                                                 |
| I3 Audit               | `I3AuditLink`              | `audit: I3AuditRef` (its text is the member's name)                                |
| I3 Audit Campaign      | `I3AuditCampaignLink`      | `campaign: I3AuditCampaignRef`                                                     |
| I3 Bundle              | `I3BundleLink`             | `bundle: I3BundleRef`                                                              |
| I3 Template            | `I3TemplateLink`           | `template: I3TemplateRef`                                                          |
| Organisation Group     | `OrganizationGroupLink`    | `group: OrganizationGroupRef`                                                      |
| Person                 | `PersonLink`               | `person: PersonRef & Partial<Pick<PersonData, "email">>`                           |
| Skill                  | `SkillLink`                | `skill: SkillRef`                                                                  |
| Skill Group            | `SkillGroupLink`           | `group: SkillGroupRef`                                                             |
| Skill Package          | `SkillPackageLink`         | `skillPackage: SkillPackageRef`                                                    |
| Team                   | `TeamLink`                 | `team: TeamRef & Partial<Pick<TeamData, "description">>`                           |
| Team Membership        | `TeamMembershipLink`       | `teamMembership: TeamMembershipRef`                                                |
| User (system admin)    | `UserLink`                 | `user: UserRef & Partial<Pick<UserData, "email">>`                                 |
| User (org admin)       | `OrgUserLink`              | `user: UserRef & Partial<Pick<UserData, "email">>`                                 |

`UserLink` goes to the system admin's user page (`/system/admin/users/[user_id]`), which only
system admins can open. On an org-scoped page use `OrgUserLink`, which goes to the user's page in
the current organization's admin (`/orgs/[slug]/admin/users/[user_id]`).

The D4H wrappers have a few quirks of their own:

- Their `Ref`s are nested picks of the D4H records (`owner: {id}` is the team, a model's
  `brand: {id}` its brand), so a full `D4HMember`, `D4HEquipmentItem` or `D4HEquipmentModel`
  passes straight through.
- `D4HTeamLink`, `D4HMemberLink`, `D4HEquipmentItemLink` and `D4HIssuedTypeLink` link only in
  team scope, because their pages live only there (`/teams/[slug]/d4h…`,
  `/teams/[slug]/d4h-i3/issued-types/…`). A team, member or item links only when its
  `owner.id` (a team's own `id`) is the current team's linked D4H team
  (`useOptionalTeam()?.d4h?.d4hTeamId`, via `useOwnD4HTeamSlug`); an issued type links in any
  team with a D4H link. Everywhere else, org scope included, they render the same text unlinked.
  So `D4HOwner` takes no `linkable` prop: `D4HTeamLink` decides.
- `D4HMemberLink` renders plain `Member #<id>`, with no link, when `name` is `null`: the member
  isn't in the team's member list, so its page would 404.
- `D4HEquipmentItemLink`'s text is `label ?? <D4HItemRef value={ref} />`. `D4HItemRef`
  (`src/components/d4h/d4h-item-ref.tsx`) sets AVUT's `#` prefix apart in a muted monospace,
  because D4H refs are free text and some already start with `#`. Use it wherever a ref renders
  outside a plain string. Pass `label` only when the call site holds a ready-made label and no
  ref. `EntityLink`'s `title` is a `ReactNode` for this.
- `D4HEquipmentCategoryLink`, `D4HEquipmentTypeLink`, `D4HEquipmentBrandLink` and
  `D4HEquipmentModelLink` follow the scope: they link to the team's catalogue pages
  (`/teams/[slug]/d4h/{categories,types,brands,models}/…`) in team scope and the org's
  (`/orgs/[slug]/d4h/…`) in org scope (`useD4HCatalogueLinkScope` + `scopedRoute()`). In team
  scope, a record whose `owner` is another D4H team links to the org page, since the team's
  catalogue doesn't have it; pass `owner` when you have it. They render only inside one of those
  two scopes (they throw elsewhere).
- A catalogue record's `owner` (category, type, brand, model) is the resolved owner with its
  `title`, which the hover card shows. A caller building the ref from a template's snapshot
  titles adds the owner it looked up, or leaves it out.
- D4H brand and model ids on an item can be `null`; render those as plain text at the call
  site rather than building a link.

Each wrapper resolves its own route internally, so callers don't need a slug in scope just to
render a link (drop it from `useMemo` deps if it's no longer used for anything else). The
`route()` wrappers source `organization.slug` from `useOrganization()`; the catalogue links above
take the slug from the current scope. Each renders whatever
enrichment field it has as the `HoverCardContent` body:

```tsx
// Table cell — no route()/organization.slug needed at the call site
cell: (ctx) => <PersonLink person={ctx.row.original} />;
```

```tsx
// Inline in a detail page
<DataItem inline>
  <DataItemTitle>Team</DataItemTitle>
  <DataItemValue>
    <TeamLink team={team} />
  </DataItemValue>
</DataItem>
```

Only reach for `EntityLink` directly when adding a new entity type (see below) — never as a
substitute for an existing wrapper.

## Prop typing: intersect the `Ref` schema, don't hand-roll the shape

A wrapper's prop is typed as `<Entity>Ref & Partial<Pick<<Entity>Data, "<enrichment field>">>`
— the `Ref` schema (`src/lib/schemas/<entity>.ts`) supplies `{id, name}` (or, for
`TeamMembershipRef`, `{teamId, personId, name}` — team memberships have no single-id detail
route), and the `Partial<Pick<...>>` half adds whatever extra field the hover card shows
(`email` for `PersonLink`/`UserLink`, `description` for `TeamLink`). `TeamMembershipLink`
has no enrichment field, so its prop is just `TeamMembershipRef`.

This is a structural type, not a request to construct a bare `Ref` at the call site: a
caller already holding the full `PersonData`/`TeamData`/`UserData` (the common case) can
pass it straight through — it satisfies the intersection as-is. Only construct a literal
`{id, name, ...}` object when the call site's data doesn't already carry an `id`/`name` in
that shape (e.g. `organization-content.tsx`'s system-admin member row, which parses the
router's plain `string` `userId` through `UserId.schema.parse` first to get a branded
`UserId` before building the `UserRef`).

Don't re-derive `Pick<PersonData, "id" | "name">` (or the `Team`/`User` equivalent) inline —
use the `Ref` schema.

## Adding a new entity type

1. Add `<Entity>Ref` to `src/lib/schemas/<entity>.ts` if it doesn't already exist — `{id, name}`
   for anything with a single-id detail route, or the full identifying key (as
   `TeamMembershipRef` does) when it doesn't. A Ref may carry `title` instead of `name` when
   the record itself does, as the D4H records do.
2. Add `src/components/entity-links/<entity>-link.tsx`, following an existing wrapper as a
   template: resolve the route with `route()`, pass `title`/`type` to `EntityLink`, and put
   any enrichment field in `children`.
3. Only build the enrichment fields a wrapper actually needs right now. `EntityLink` never
   fetches on hover — it renders only data the caller already has in hand (no loading state,
   no round trip) — so don't widen a `Ref` schema speculatively for a field no call site
   passes yet.
