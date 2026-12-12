# Fake D4H server for the demo org

**Date:** 2026-12-12
**Issue:** [#673](https://github.com/redcloud-nz/avut/issues/673)
**Branch:** `feat/d4h-demo-server`, worktree `.claude/worktrees/d4h-demo-server`
**DB:** no migration (`serverCode`/`d4hServerCode` are plain `String` columns). Running `seed:demo` writes to shared `avut`, so it needs the user's permission each time.
**Written against:** integration @ daa68cbf

## Decisions

- **`demo` is a real `D4HServerCode`**, so stored values parse everywhere (`D4HServerCode.schema`, token metadata, `Organization_D4H`, `Team_D4H`, org settings). Nothing switches exhaustively over the codes (no `switch`, no `Record<D4HServerCode, …>`). "Open in D4H" links for demo records point at `*.d4h.demo.invalid`, which is fine.
- **`demo` is not selectable.** A new `D4HServerCode.selectableSchema` (`ap | eu | us`) and `D4HSelectableServerList` are what user input uses:
  - the two add-token dialogs. The org one reads `server.tokensUrl` without a guard, which is safe only with the selectable list.
  - the access-token router's create/refresh inputs.
  - the org default-server setting. The settings router validates `OrganizationSettingsSlices.input`, which `defineSettingsSlices` builds from the stored schema, so add a `refine` on the `integrations.d4h` slice patch in `settings-router.ts` that rejects `defaultServer: "demo"`, and switch the picker in `update-d4h-default-server.tsx` to the selectable list. The stored parse keeps the full schema.
- **The fake goes in through openapi-fetch's `fetch` option.** For a token with `serverCode === "demo"`, `getD4HFetchClient` passes `fetch: demoD4HFetch` and the demo `baseUrl`. Nothing patches `globalThis.fetch`, and no request leaves the process. The read-only middleware (`ForbiddenError`) and the `Authorization` header still run unchanged.
- **The fake fails closed in production.** `getD4HFetchClient` throws for a `demo` token when `VERCEL_ENV === "production"`, decided the way `sendEmail` decides (`src/server/email.ts`), with no override. Preview isn't guarded, as the issue asks: a demo token only reaches a database through `seed:demo`, which refuses non-local hosts, and preview databases are never seeded.
- **Fixture data is plain data, separate from the fake's code.**
  - Fixtures (records and fixed ids) live in `src/lib/demo/d4h/`, with no `server-only` marker, so the seed can import them too. They're made-up data, so nothing is lost if a client bundle reaches them; nothing on the client imports them.
  - The request router `demoD4HFetch` lives in `src/server/d4h-api/demo/fetch.ts` (`server-only`).
  - Date-relative records are built by a function of "now", called per request, so a dev server that runs past midnight doesn't drift.
- **Fixture ids are fixed and easy to recognise:**

  | Record       | Id(s)                                                      |
  | ------------ | ---------------------------------------------------------- |
  | Organisation | `9000`                                                     |
  | Team         | `9100`, subdomain `erehwon-demo`                           |
  | Members      | `9200 + i`, where `i` is the index into the demo personnel |
  | Catalogue    | `9300…`                                                    |
  | Locations    | `9400…`                                                    |
  | Items        | `9500…`                                                    |
  | Activities   | from `9800`                                                |
  | Attendance   | from `9900`                                                |

- **The whoami membership is Harriet Blackwood's member** (the person the owner login is linked to), because `myActivitiesToday` reads attendance by `whoami.members[].id`.
- **Fixtures use the demo org's people.** `PERSONNEL_NAMES`, `emailLocalPart` and `EMAIL_DOMAIN` move from `prisma/seed-demo.ts` into `src/lib/demo/personnel.ts`. Every member has an email.
- **The fake answers the endpoints in the table below and honours their filters.** An unknown path gets a JSON `404` and a `console.warn` naming it, so a gap shows up as an error, not as empty data.
- **Writes succeed and change nothing.**
  - `PATCH …/equipment/{id}` answers `200` with the unchanged item.
  - `POST …/equipment` answers `201` with `{ id }`: a fresh id from a counter outside the fixture range, which then 404s on read.
  - The demo tokens are `ReadWrite`, so these paths can be reached.
- **The token is stored encrypted, like a real one.**
  - `encryptValue`/`decryptValue` (pure functions, the secret passed in) move to `src/server/encrypt-value.ts`. That file goes in the `require-server-only` ignores in `eslint.config.mjs`, next to `src/server/prisma.ts`, with the same "runs under tsx" comment.
  - `src/server/encrypt.ts` re-imports them; `encryptDBValue`/`decryptDBValue` stay put.
  - The seed reads the encryption secret from `process.env` (the same `.env.local` variable `encryptDBValue` uses), which is allowed in `prisma/`.
- **What the seed adds to the demo org.** Each row's cached fields come from the fixture constants, so the cards agree with the fake.

  | What                 | Details                                                                                                                                                                                                                                                                                                                                                                                                                       |
  | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Tokens               | Two `ProviderCredential` rows, `provider: "D4H"`, `ReadWrite`, status as the router sets it, `expiresAt` = now + 10 years, ids from `ProviderCredentialId.create()`, `metadata` that parses as `D4HProviderMetadata` (`{ provider: "D4H", serverCode: "demo", d4HTeams, d4HOrganisations }`, built from the fixture whoami and organisation). One is org-owned ("Demo D4H"); the other is personal, for `owner@demo.avut.nz`. |
  | Org settings         | `integrations.d4h.enabled = true`, `integrations.d4h.syncToken` = the org token; modules `d4h`, `d4h-i3` and `d4h-nag` enabled; `modules.d4h-nag.d4hTokenId` = the org token.                                                                                                                                                                                                                                                 |
  | `Organization_D4H`   | `serverCode: "demo"`, organisation `9000` with name, timezone, currency and reporting start; `syncTokenId` = the org token.                                                                                                                                                                                                                                                                                                   |
  | Team                 | Erehwon Response Team gets a slug (`erehwon-response`) and a `Team_D4H` link to `9100`: name, `d4hServerCode: "demo"`, org id, timezone, `linkTokenId`.                                                                                                                                                                                                                                                                       |
  | `TeamMembership_D4H` | One per person, with member id, status, position and ref matching their fixture member.                                                                                                                                                                                                                                                                                                                                       |
  | `TeamUser`           | A grant for the owner login, so the team-scope pages open.                                                                                                                                                                                                                                                                                                                                                                    |
  | I3 access            | The owner login's role becomes `owner,i3-admin`, since `owner` alone has no I3 permissions.                                                                                                                                                                                                                                                                                                                                   |
  | I3 templates         | A few `I3Template` + `I3Template_D4H` rows (and a variant or two) built from the fixture category and kind ids, so the issue form has something to issue.                                                                                                                                                                                                                                                                     |
  | Nag rules            | One or two `D4HNagRule` rows for the team, with a look-ahead that reaches the fixture exercises that have `REQUESTED` attendance.                                                                                                                                                                                                                                                                                             |

### Endpoints the fake must answer

These come from an inventory of every caller; the plan review found none missing. All go through `getD4HFetchClient`, and `{context}` is always `team`.

- List responses are `{ results, page, pageSize, totalSize }`. No caller pages, so return `page: 0` and `totalSize = results.length`, and ignore `size`.
- Query arrays arrive exploded (`status=A&status=B`).
- Answer with real `Response` objects: openapi-fetch reads `ok`, `status`, `statusText`, `headers` (`Content-Length`), and `json()`/`text()`.

| Path                                                                    | Filters (meaning)                                                                                                                                                                                     |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v3/whoami`                                                        | —                                                                                                                                                                                                     |
| `GET /v3/team/{t}/organisations/{o}`                                    | 404 for an unknown id                                                                                                                                                                                 |
| `GET /v3/team/{t}/teams/{t}`                                            | —                                                                                                                                                                                                     |
| `GET /v3/team/{t}/members`                                              | `status` (repeated, any of), `id` (repeated, any of)                                                                                                                                                  |
| `GET /v3/team/{t}/members/{m}`                                          | 404 for an unknown id                                                                                                                                                                                 |
| `GET /v3/team/{t}/attendance`                                           | `member_id`; `starts_before` (starts < x); `ends_after` (ends > x); `activity_id` (repeated); `status`                                                                                                |
| `GET /v3/team/{t}/events`, `…/exercises`                                | `after` = **ends** after x; `before` = **starts** before x (exclusive); `starts_after` = starts ≥ x                                                                                                   |
| `GET /v3/team/{t}/{events,exercises,incidents}/{id}`                    | 404 for an unknown id                                                                                                                                                                                 |
| `GET /v3/team/{t}/equipment`                                            | `only_current` (drops retired items only; INACTIVE stays, per the 2026-10-22 probe); `parent_id`; `kind_id`/`model_id` (repeated); `member_id` (items whose location is that member); `id` (repeated) |
| `GET /v3/team/{t}/equipment/{id}`                                       | 404 for an unknown id                                                                                                                                                                                 |
| `GET /v3/team/{t}/equipment-{categories,kinds,brands,models,locations}` | `type` on kinds                                                                                                                                                                                       |
| `PATCH /v3/team/{t}/equipment/{id}`                                     | no-op, `200`                                                                                                                                                                                          |
| `POST /v3/team/{t}/equipment`                                           | no-op, `201 { id }`                                                                                                                                                                                   |

## Tasks

### Review group A: data layer

- [x] **Task 1: `demo` server code, not selectable, fails closed in production** — `feat(d4h): add the dev-only demo server code`
  - **Files:**
    - `src/lib/d4h-servers.ts`
    - `src/trpc/routers/d4h-access-tokens-router.ts`
    - `src/trpc/routers/settings-router.ts`
    - `src/components/organization-settings/update-d4h-default-server.tsx`
    - both `add-d4h-access-token-dialog.tsx` (user-settings and org-admin)
    - `src/server/d4h-api/client.ts`
    - tests beside them
  - **Do:**
    - Add `demo` to `D4HServerCode`/`D4HServerCodes`/`D4HServerList`: name "Demo (fake D4H, dev only)", `apiUrl: "https://api.d4h.demo.invalid"`, `teamManagerHost: "team-manager.d4h.demo.invalid"`, no `tokensUrl`.
    - Add `D4HServerCode.selectableSchema` and `D4HSelectableServerList`.
    - Switch the dialogs, the router inputs and the default-server picker to them, and add the settings-patch `refine` (Decisions).
    - In `getD4HFetchClient`, add the production throw for `demo`. The `fetch` injection comes in Task 4.
  - **Done when:**
    - The router rejects create/refresh with `serverCode: "demo"`, and the settings patch rejects `defaultServer: "demo"`.
    - Neither the dialogs nor the picker list Demo.
    - Tests show `getD4HFetchClient` throws for a demo token with `VERCEL_ENV=production`, and not otherwise.
    - `npm run check` passes.

- [x] **Task 2: share the demo personnel** · `mechanical` — `refactor(demo): share the demo personnel with the seed`
  - **Files:** `src/lib/demo/personnel.ts` (new), `prisma/seed-demo.ts`.
  - **Do:** Move `PERSONNEL_NAMES`, `emailLocalPart` and `EMAIL_DOMAIN` from the seed into the new module, exported, and import them in the seed. No change in behaviour.
  - **Done when:** The seed's people are unchanged (same names, emails and order), and `npm run check` passes.

- [x] **Task 3: D4H fixtures** — `feat(demo): add the demo D4H fixtures`
  - **Files:** `src/lib/demo/d4h/*.ts` (new: ids, organisation/team/whoami, members, catalogue, equipment, activities and attendance), `src/lib/demo/d4h/fixtures.test.ts`.
  - **Do:** Write the fixtures, shaped to `src/lib/schemas/d4h/`:
    - **Whoami:** Harriet's member in team `9100`, with READ/UPDATE/CREATE on equipment and members.
    - **Organisation `9000`:** "Erehwon Civil Defence", `Pacific/Auckland`, NZD.
    - **Team `9100`:** "Erehwon Response Team", subdomain `erehwon-demo`, `Pacific/Auckland`.
    - **Members:** one per person, each with an email. Most are `OPERATIONAL`, a few `NON_OPERATIONAL`, one `RETIRED`. Give them positions and refs.
    - **Catalogue:** 4–6 categories; about 10 kinds, mixing `EQUIPMENT`/`SUPPLY`/`VEHICLE`; a few brands, models and locations. All owned by the team, except one owned by the organisation.
    - **Equipment:** about 40 items with made-up kit codes (`EK-001…`).
      - Some are containers holding others (`parents`).
      - Most are `OPERATIONAL`; a few are `UNSERVICEABLE`, `LOST` or `INACTIVE`, and one is retired.
      - Several are issued to members (`location: { resourceType: "Member", id }`), Harriet among them.
    - **Activities:** events and exercises over the past and next few weeks, plus one incident; one event and one exercise are happening today.
    - **Attendance:**
      - most members on the past activities;
      - Harriet on today's activities;
      - `REQUESTED` on the upcoming exercises.

    Date-relative records come from a `(now: Date) => …` function.

  - **Tests:**
    - Every record parses with its schema.
    - Every item parses with `D4HEquipmentListItem`, `D4HEquipmentItemDetail` and `D4HEquipmentItem`.
    - Every member parses with `D4HMember.schema`.
    - Catalogue lists parse with each type's `inputSchema`.
    - Whoami plus the organisation feed `D4HProviderMetadata`.
  - **Done when:** The tests pass and `npm run check` passes.

- [x] **Task 4: `demoD4HFetch`, wired into the client** — `feat(d4h): answer demo tokens from the fake D4H server`
  - **Files:** `src/server/d4h-api/demo/fetch.ts`, `src/server/d4h-api/demo/fetch.test.ts`, `src/server/d4h-api/client.ts`.
  - **Do:**
    - `demoD4HFetch(input, init?)` builds a `Request`, routes on method and path, applies the filters with the meanings in the table, and answers with a JSON `Response` (a proper `statusText` too).
    - Wire it into `getD4HFetchClient` through the `fetch` option, with the demo `baseUrl`.
  - **Tests:**
    - Each route answers.
    - Each filter narrows as the table says (overlap for `after`/`before`; `only_current` keeps INACTIVE and drops retired).
    - An unknown path gets a 404.
    - PATCH and POST answer without changing a later GET.
    - Calling the helpers in `client.ts`/`equipment.ts` with a demo token returns fixture data.
  - **Done when:** The tests pass and `npm run check` passes.

### Review group B: seed and docs

- [x] **Task 5: the seed links the demo org to the fake D4H** — `feat(demo): link the demo org to the fake D4H server`
  - **Files:** `src/server/encrypt-value.ts` (new), `src/server/encrypt.ts`, `eslint.config.mjs`, `prisma/seed-demo.ts`.
  - **Do:**
    - Move the encryption functions, as in Decisions.
    - Then add the tokens, org settings, `Organization_D4H`, team slug, `Team_D4H`, `TeamMembership_D4H` and `TeamUser` rows from the Decisions table. The token string is a fixed non-secret like `demo-token`.
    - Print the new rows in the seed's summary.
    - Don't run the seed.
  - **Done when:** `npm run check` passes.

- [x] **Task 6: the seed adds I3 templates, Nag rules and the owner's I3 role** — `feat(demo): seed I3 templates, Nag rules and the owner's I3 role`
  - **Files:** `prisma/seed-demo.ts`.
  - **Do:**
    - Make the owner login `owner,i3-admin`.
    - Add a few `I3Template` + `I3Template_D4H` rows, with a variant or two, from the fixture category and kind ids. Follow how the I3 router creates them; ids come from their schemas.
    - Add one or two `D4HNagRule` rows for the team, whose look-ahead reaches the `REQUESTED` exercises.
  - **Done when:** `npm run check` passes, and the user has run `npm run seed:demo` (with permission) and it completes.
  - **Pending:** the user hasn't run `npm run seed:demo` yet.

- [x] **Task 7: docs say D4H pages are shot in the demo org** · `mechanical`
  - **Files:** `.claude/skills/avut-doc-screenshots/SKILL.md` (and its reference files that mention D4H), `.claude/skills/avut-test-in-browser/SKILL.md` (the D4H rows of its account table), `AGENTS.md` → D4H Integration (one bullet).
  - **Do:**
    - The skills: D4H, D4H I3, kit check and attendance pages are tested and shot in the `demo` org as `owner@demo.avut.nz` against the fake D4H. The team scope is `/teams/erehwon-response`. A real org, with the user driving, only when the fake can't show something.
    - AGENTS.md, one bullet: `demo` is a dev-only fake server, its fixtures live in `src/lib/demo/d4h/` and its router in `src/server/d4h-api/demo/`, and a new D4H endpoint needs a route and a fixture there.
  - **Done when:** The three files say so, and none of them says any longer that D4H pages can't be tested without a personal token.

**Visual checkpoint after group B.** Once the user has run the seed, sign in as `owner@demo.avut.nz` on the worktree's dev server (port 3106) and open:

- the org D4H module: teams, members, equipment, catalogue, tasks, today;
- `/teams/erehwon-response`'s D4H pages;
- the I3 issue/return forms;
- the Nag pages.

## Docs impact

None user-facing (dev only). The milestone's D4H screenshots (#565) can be taken in the demo org once this merges.

## Out of scope

- A `demo` server in production, or in the production demo org.
- Stateful writes (a PATCH that reads back changed).
- Endpoints the app doesn't call.
- Changing `/avut-docs`, or re-shooting any screenshot.

## Parked

(none yet)

## Review notes

- Group A: make the production guard in `getD4HFetchClient` truly fail closed. Allow `demo` only when the environment is positively not production: `VERCEL_ENV` is `preview`/`development`, or `VERCEL_ENV` is unset and `NODE_ENV` is `development`/`test`. Throw otherwise. Update the docblock and the tests (`next start` with no `VERCEL_ENV` must throw).
- Group A: in `update-d4h-default-server.tsx`, build the form schema as `z.object({ defaultServer: D4HServerCode.selectableSchema })`, so a stored `demo` fails inline.
- Group A: `src/lib/demo/personnel.ts` is missing the MIT copyright header.
- Group B: in `.claude/skills/avut-test-in-browser/SKILL.md`'s account table, take `d4h-i3` out of the `christchurch-cdem` admin row (or limit that row to I3 work that doesn't need D4H), and add `d4h-nag` to the new demo D4H row. Reword "don't switch more modules on there" to say "beyond what `seed:demo` turns on".
