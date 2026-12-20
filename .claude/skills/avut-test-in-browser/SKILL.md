---
name: avut-test-in-browser
description: Use when verifying any change against the running local dev server in a real browser — nearly every page in AVUT sits behind auth, so this covers getting signed in first, plus switching accounts or impersonating a user to check role-/permission-gated behavior
---

# Test in Browser

## Overview

Almost every route in AVUT lives under `(authenticated)` and requires a session — the exceptions are the pages under `src/app/(public)/` (marketing, `/docs`, `/auth`, invitations and the no-login `/forms`). So checking anything else always starts with getting authenticated, via `window.avut` rather than clicking through the sign-in form by hand.

`window.avut` (bound by `installDevTools()` in `src/client/dev-tools.ts`, wired up in `src/components/providers/client-provider.tsx`) is a dev-only console API, reachable from a browser tool (e.g. `chrome-devtools-mcp`'s `evaluate_script`). It's only bound outside production (`NODE_ENV !== "production"`).

```ts
interface AvutDevTools {
  signIn: (params: { email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  impersonateUser: (params: { userId: string }) => Promise<void>;
  stopImpersonating: () => Promise<void>;
  getSession: () => Promise<AuthClientSession | null>;
}
```

Each function does a full navigation afterward (`signIn`/`signOut` follow the same `/auth/post-sign-in` / `/auth/sign-in` paths the real forms use; `impersonateUser`/`stopImpersonating` reload in place) — there's no in-tree way to reach React Query's cache or Next's RSC router cache from a plain console call, so a real page load is what guarantees nothing from the old identity lingers. Don't call these expecting an SPA-style transition; wait for the navigation before asserting on the resulting page.

## Prerequisites

1. **A running local dev server** on this checkout's port (AGENTS.md → Dev servers): in a worktree, `npm run dev:port`; in the main checkout, the user's 3000, or 3100 if an agent started one. Check with `curl -s -o /dev/null -w "%{http_code}" http://localhost:<port>`. If nothing answers, start one yourself in the background — `npm run dev` in a worktree, `PORT=3100 npm run dev` in the main checkout — and stop it when you're done. Never start 3000.
2. **A test account to sign in as**, and its password. For most testing any existing account works. Only impersonation additionally needs a global admin account (`User.role = "admin"`) — there should already be one at `delivered+admin-test@resend.dev`, confirmable with:
   ```
   bash .claude/skills/avut-test-in-browser/test-data.sh admins
   ```
   If none exists, ask the user rather than promoting an account yourself.

   **Which account reaches which module** (set up 2026-10-16):

   | Module | Sign in as | Org |
   | --- | --- | --- |
   | org-admin, skill-track, skill-package-builder, system-admin | `delivered+admin-test@resend.dev` (global admin; Admin, Skills Admin, I3 Admin, Skills Author) | `christchurch-cdem` |
   | notes (org) | `owner@demo.avut.nz` (see `avut-doc-screenshots` for the password) | `demo`. Notes is off in `christchurch-cdem` |
   | team scope as a team-only role (no org view since #528: the org 404s, sign-in lands in the team) | sign in as the admin test account, then impersonate Test Person 4 (`delivered+test4@resend.dev`, `IapIWScOw1M7ocy3`; `member`, `skills-assessor`), whose one grant is `nzrt10`. In `demo`, `assessor@`, `responder@` and `member@demo.avut.nz` are team-only too, each with a grant on `/teams/erehwon-response` | `christchurch-cdem` |
   | user-dashboard, user-notes, user settings | any account | — |
   | d4h, d4h-i3, d4h-nag, kit checks, attendance (D4H-backed pages) | `owner@demo.avut.nz` (`owner,i3-admin`; password as in `avut-doc-screenshots`), against the fake D4H server; team scope is `/teams/erehwon-response`. A real org, with the user driving, only when the fake can't show something | `demo` |

   Don't add the admin test account to `demo` or switch on modules there beyond what `seed:demo` turns on: it's the seeded org the docs screenshots are taken from.

**Finding records to test against.** Use `test-data.sh` rather than writing `psql` by hand. It's read-only and allow-listed, and in a worktree the harness refuses an inline `psql "$POSTGRES_URL_NON_POOLING" …` anyway:

```
bash .claude/skills/avut-test-in-browser/test-data.sh orgs                    # slugs, personnel and member counts
bash .claude/skills/avut-test-in-browser/test-data.sh users    --org demo     # emails, ids, org roles (to impersonate)
bash .claude/skills/avut-test-in-browser/test-data.sh sessions --org demo     # latest skill check sessions, with check counts
bash .claude/skills/avut-test-in-browser/test-data.sh teams    --org demo
bash .claude/skills/avut-test-in-browser/test-data.sh grants   --org christchurch-cdem   # team grants, with the holders' org roles
```

`--org` is optional. If you need a lookup it doesn't have, add a kind to the script rather than reaching for `psql`.
3. **The account's password**, stored at `DEV_ADMIN_TEST_PASSWORD` in `.env.local` for the admin test account (gitignored, local-only — this is deliberately not something to save into Claude's own memory). A broad `cat .env.local` / `source .env.local && echo` is blocked by the permission classifier for surfacing every other secret alongside it; retrieve just this one value with the allow-listed helper:
   ```
   bash .claude/skills/avut-test-in-browser/print-test-account-password.sh
   ```
   It prints only the `DEV_ADMIN_TEST_PASSWORD` value. Pass it straight to `window.avut.signIn({ email: "delivered+admin-test@resend.dev", password: <value> })` — don't write it to a file, commit it, or save it to memory.

## Usage

Plain sign-in, for testing anything that just needs _a_ logged-in session:

```js
await window.avut.signIn({ email: "...", password: "..." });
```

Switching identity to check role-/permission-gated UI, without needing separate credentials per role — sign in as the admin test account, then impersonate the target user:

```js
await window.avut.signIn({ email: "delivered+admin-test@resend.dev", password: "..." });

// Look up a target user id (test-data.sh users --org <slug>), then impersonate them
await window.avut.impersonateUser({ userId: "..." });

// Verify the session actually switched
const { user, session } = await window.avut.getSession();
// session.impersonatedBy is set while impersonating

// Drop back to the admin account
await window.avut.stopImpersonating();
```

To test a specific org role (`owner`, `member`, `i3-editor`, `skills-assessor`, `skills-author`, …), impersonate a user who holds that role via their `OrganizationUser.role` in the target org — `window.avut` only switches _who_ you are, not what role they hold in a given org.

## Common mistakes

- Trying to load an authenticated page before signing in — it will redirect to `/auth/sign-in`, which can look like the navigation "failed" when it actually just needs a `window.avut.signIn(...)` first.
- Calling `impersonateUser` from an account that isn't flagged `role: "admin"` — it will fail authorization.
- Assuming the promise resolving means the page is ready — the resulting navigation happens after, so snapshot/query the page only once it's landed.
- Reaching for this in production or against a non-local environment — `window.avut` won't exist there by design.
