# Dependencies

Why `package.json` and `.npmrc` hold what they do, where the reason isn't obvious from the code. `package.json` can't hold comments, so they live here. Update this file in the same commit that adds, removes or changes an override, a pin or one of the entries below.

## `.npmrc`: `omit=peer`

npm installs missing peer dependencies by default. `prisma-mock` declares `jest-mock-extended`, which declares jest as a peer; we test with Vitest and never import jest, but npm installed jest and a deprecated glob/inflight chain to satisfy it. `omit=peer` stops that.

The catch: a package that only _peers_ on something gets it only if something else installs it. `@vitejs/plugin-react` and `@vitest/mocker` peer on `vite`, which is fine because `vitest` depends on it outright; `better-auth` peers on `mysql2`, which Prisma installs (see below). If a peer-only package goes missing after a dependency change, list it directly.

jest 29 still appears in the lockfile (never installed), and with it glob 7. Dependabot alerts on those can be dismissed as not used.

## Overrides

Each override forces a transitive package to a version its consumer doesn't ask for. Remove one when every consumer's own range already reaches the version, then run `npm install` and `npm audit`.

| Override                                     | Who asks for something else                                                                                                                                   | Why we override                                                                                                   | Remove when                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `@types/react`, `@types/react-dom`: `19.2.2` | `@testing-library/react`, `@prisma/studio-core` (`^18 \|\| ^19`)                                                                                              | One copy of React's types, matching the exact `react`/`react-dom` 19.2.0 pin. Two copies make JSX types disagree. | We move off the exact React pin.              |
| `deepmerge-ts`: `^8.0.2`                     | `@prisma/config` pins `7.1.5`                                                                                                                                 | GHSA-ggr8-5vv4-36mx.                                                                                              | Prisma's pin reaches 8.                       |
| `eslint-plugin-react-hooks`: `7.0.1`         | `eslint-config-next` wants `^7.1.0`                                                                                                                           | 7.1's React Compiler rules flag 12 existing call sites. Not a security pin.                                       | Those call sites are fixed: drop it and lint. |
| `js-yaml`: `^4.3.2`                          | `gray-matter` (via content-collections) and `@istanbuljs/load-nyc-config` want `^3.13.1`; `@mdxeditor/editor` pins `4.1.1`; `@eslint/eslintrc` wants `^4.1.0` | Patched js-yaml (2026-09).                                                                                        | All four reach `^4.3.2`.                      |
| `mysql2`: `^3.22.0`                          | `prisma` pins `3.15.3` (for Studio's MySQL support); `better-auth` peers on `^3.0.0`                                                                          | Patched mysql2 (2026-09). Neither is our driver: the app talks to Postgres through `pg`.                          | Prisma's pin reaches 3.22.                    |
| `next`: `$next`                              | `@react-email/ui` pins an exact Next version                                                                                                                  | Keeps the email preview's Next on ours, so a Next security fix covers both (2026-10, `next/og` RCE).              | Never, while we use `@react-email/ui`.        |
| `toml`: `^5.0.1`                             | `remark-mdx-frontmatter` (via `mdx-bundler`) wants `^3.0.0`                                                                                                   | GHSA-82x6-q7mm-w9cf, GHSA-v5mp-jgw5-2x6j.                                                                         | mdx-bundler updates it.                       |
| `uuid`: `^11.1.1`                            | `mdx-bundler` wants `^9.0.1`                                                                                                                                  | GHSA-w5hq-g745-h8pq. We don't use uuid ourselves.                                                                 | mdx-bundler updates it.                       |
| `zod`: `$zod`                                | `@vercel/cli-config` (via `@flags-sdk/vercel`) pins `4.1.11`                                                                                                  | One copy of zod, so schemas and their types are shared across packages.                                           | Never: keep one zod.                          |

`$name` means "the version of our own direct dependency `name`", so those two need `next` and `zod` to stay direct dependencies.

## Direct dependencies with a non-obvious reason

- **`vite`** (dev): nothing imports it. It pins vite to 7.x, which the vite security patch (#688) would otherwise have bumped to 8 through vitest's `^6 || ^7 || ^8`. Moving to 8 is noted on #687.
- **`dotenv`** (dev): only `prisma.config.ts` imports it, as Prisma's documented setup. It reads `.env`, which we don't have; the app gets `.env.local` from Next, and scripts from `dotenv-cli` (`dotenv -e .env.local -- …` in `package.json` scripts).
- **`@content-collections/cli`** (dev): nothing imports it, but it provides the `content-collections` command for `npx content-collections build`, the local check that help cards' `guide` anchors still exist (`content/README.md`). Without it, npx fetches an unrelated registry package named `content-collections`.
- **`github-slugger`**: `content-collections/heading-anchors.ts` builds the table of contents with it so its ids match the ones `rehype-slug` gives the headings. Both use the same copy.
- **`@react-email/ui` and `react-email`** (dev): pinned exactly, to the same version, for the `npm run dev-email` preview server.

## Deliberately not listed

- **`@dnd-kit/abstract`, `@dnd-kit/dom`**: we import their modifiers, but dnd-kit's docs say `@dnd-kit/react` is the only package to install and these come with it. knip reports them as unlisted; that's expected.
- **`shadcn`**: the parts of its stylesheet we use are copied into `src/app/shadcn.css` (#687). `npx shadcn@latest add` still works; see `src/components/ui/README.md` for what to check after adding a component.
- **`openapi-typescript`**: runs through `npx` when D4H's spec changes. The command is at the top of `src/server/d4h-api/client.ts`.

## Heavy, and kept

Checked in #687; not worth changing:

- **`eslint-config-next`** (dev, ~170 packages of its own): about 100 of them are es-shim polyfills under `eslint-plugin-import`, `jsx-a11y` and `react`. It's Next's documented lint setup and nothing ships.
- **`prisma`** (dev) and **`@prisma/client`**: most of the size is Studio, `prisma dev` (PGlite) and query compilers for databases we don't use. The server build traces only the Postgres compiler.
- **`@mdxeditor/editor`** (~125 packages of its own): we use its basic plugins only. It loads with `dynamic()`, and the build tree-shakes the rest (no CodeMirror or Sandpack in the client bundle).

## Looking for unused dependencies

`npx knip --dependencies` is a good start, but check every hit by hand. It misses CSS `@import`s, `package.json` scripts, generated code (`schema.d.ts`) and config files, and it can't load `prisma.config.ts` without a database URL.
