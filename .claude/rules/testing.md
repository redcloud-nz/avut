---
paths:
  - "**/*.{test,spec}.{ts,tsx}"
  - "src/test/**"
---

# Testing

Vitest with jsdom environment. Tests live alongside source files; the include glob is `**/*.{test,spec}.{ts,tsx}`.

### In-memory Prisma

Tests use `prisma-mock` (not `prismock` — that library is unmaintained and incompatible with Prisma 7). A thin wrapper in `src/test/create-prisma-mock.ts` hides the messy Prisma 7 API:

```ts
import { createMockPrisma } from "@/test/create-prisma-mock";

const db = createMockPrisma(); // fresh in-memory PrismaClient
```

The wrapper also makes model calls lazy, like Prisma's own `PrismaPromise`: a call runs only once it's awaited. So an array `$transaction([...])` behaves as in Postgres: a write that throws rolls back the ones before it, and the ones after it never run. Tests can assert that a failed write's paired `ctx.logEvent` left no log entry. The rollback restores a snapshot of the whole store, so a "concurrent" write that a spy makes while the transaction runs is rolled back too. Simulate a race just before the transaction (e.g. after the lookup that precedes it), not inside it. For the same reason, two array transactions running at once on one mock aren't isolated from each other.

`prisma-mock` requires schema metadata at runtime. A generator in `prisma/schema.prisma` outputs `src/generated/dmmf.ts` — never edit it manually; regenerate with `npx prisma generate` after schema changes.

### tRPC router tests

Use `router.createCaller(ctx)` to call procedures directly. Build the context with `createAuthenticatedMockContext` from `src/test/trpc-helpers.ts`:

```ts
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { myRouter } from "./my-router";

const ctx = createAuthenticatedMockContext({
  user: { id: UserId.create() }, // required
  permissions: { thing: ["create"] }, // defaults to {}
  prisma: db, // required — inject the mock db
});
const caller = myRouter.createCaller(ctx);
```

**Fixture IDs**: use the `.create()` factory on branded ID types instead of casting — `PersonId.create()`, `TeamId.create()`, `SkillId.create()`, etc. Use plain `nanoId16()` only for unbranded string IDs.

**Dataset structure**: seed a single shared dataset in `beforeAll` scoped inside the outer `describe`, then write each test as an assertion about the correct slice of that data. Only use `beforeEach` seeding when tests genuinely need isolated state.

```ts
describe("myRouter.someQuery", () => {
    const T = { org: OrganizationId.create(), person1: PersonId.create(), ... };
    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({ data: { id: T.org, ... } });
        // seed all fixtures once
    });

    function makeCaller() {
        return myRouter.createCaller(createAuthenticatedMockContext({ ..., prisma: db }));
    }

    it("returns ...", async () => { ... });
});
```

**`server-only` and the real clients**: Vitest aliases `server-only` to an empty stub (`src/test/server-only.ts`), so marked server modules import fine in tests and no per-file `vi.mock("server-only")` is needed. Still keep `@/server/auth` and `@/server/prisma` out of test files and router files — they construct the real Better Auth and Prisma clients. Use `createMockPrisma()` and the injected-client seams instead.
