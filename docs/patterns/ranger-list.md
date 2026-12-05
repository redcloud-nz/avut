# Pattern: `Ranger` lists

`Ranger.List` (`src/components/blocks/ranger.tsx`) is for a short list whose job is finding a record and
opening it. Every row is on one page, in an order the list sets. Use `Kaga` when people need to sort,
filter by column or page through the table.

Design: #634.

## The list

`teams-list.tsx` (`src/modules/org-admin/components/teams/`) is the simplest example.

- **`records`** in the order to show them. `Ranger` doesn't sort.
- **`rowLink`** when a row has one main record to open, even when other cells have links of their own.
  The whole row is clickable and the first column holds the link, so that column's `cell` returns plain
  text, not an entity link. The other cells hold ordinary entity links. Return `null` for a row with no
  page.
- **`rowAction`** for a control at the end of a row, like a ⋮ menu or a revoke button. It takes the
  chevron's place, so it suits a row with no page best, as on the Invitations tab of `users-list.tsx`
  (`src/modules/org-admin/components/users/`). The list takes the arrow keys before a row's controls
  do (so ↓ moves past a menu's button rather than opening it), so a control in a row can't use them
  itself: no inline inputs or selects.
- **No `rowLink`** when rows have no main record. Any links are ordinary entity links in the cells, as in
  `issued-type-content.tsx` (`src/modules/d4h-i3/components/issued-types/`).
- **`tabs`** in place of a Status column, or for two kinds of record on one page (Users and
  Invitations). Give each column the `tabs` it belongs to; search looks at each tab's own columns. A tab's `noun` is how it reads in "No archived teams match …".
  A status that has no tab of its own goes in `rowLink`'s `badges`, beside the name, as in
  `packages-list.tsx` (`src/modules/skill-track/components/`).
- **`pageSize`** for a list that keeps growing, which adds **Show more**, and **`filters`** for a control
  beside the search box, as in `sessions-list.tsx` (`src/modules/skill-track/components/`).
- **`search`** on each column the search box should look at. It returns the text the cell shows, so the
  match can be highlighted.
- **`stacked`** on the columns worth keeping on a narrow page. They go under the first column. A control,
  like a switch, is **`pinned`** instead and stays at the end of the row (`assessors-list.tsx`).

## The record's page

For the list and the record's page to slide into each other:

1. Wrap `Std.ScrollContainer` in `DrilldownTransition` in **both** `page.tsx` files. It has to be outside
   the scroll container, or nothing animates.
2. Give the page's title a `SharedName` with the same `name` as `rowLink`'s `sharedName`.
3. Pass `rowLink`'s `queryKey` and the list's `recordsUpdatedAt` when the list and the page read the same
   type of record. The page then renders at once from the list's copy while the server's is on its way.
   Leave both out when the types differ.
4. Set `drillUp` on the page's `Saratoga.Breadcrumbs`.
5. Call `useBackHotkey(listHref, "Teams")`, with the same `listHref` as the breadcrumb. An archived
   record's goes to `?tab=archived`.

## Testing

Next runs the app on its own React build, which has `<ViewTransition>`; the installed `react` doesn't.
A test that renders a `Ranger` list has to mock it, as `ranger.test.tsx` does.
