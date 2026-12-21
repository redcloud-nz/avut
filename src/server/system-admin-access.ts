/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import "server-only";

import { forbidden } from "next/navigation";

import { requireSession } from "./session";

/**
 * Assert that the current user is a site-wide administrator (Better Auth `admin`
 * plugin — `session.user.role === "admin"`). This is distinct from the org-scoped
 * permission system in `organization-access.ts`.
 *
 * Uses the request-cached `requireSession()` so a page's `generateMetadata` and loader share a
 * single session lookup; `requireSession()` also handles the signed-out → sign-in
 * redirect. A non-admin raises Next's `forbidden()` interrupt (this repo enables
 * `experimental.authInterrupts` and ships `src/app/forbidden.tsx`), mirroring
 * `requireOrganizationWith` in `organization-access.ts` rather than a bare redirect.
 *
 * No standalone unit test: `@/server/auth` (transitively pulled in via
 * `./session`) imports `server-only` and cannot be loaded in the jsdom test env,
 * and there is no existing `src/server/*-access.test.ts` mocking pattern to
 * mirror. Coverage comes from the `systemAdminProcedure` tests, which exercise the same
 * `role === "admin"` gate.
 *
 * Every `system/admin` page calls it first in its loader and in `generateMetadata`: there's no
 * blocking layout above them, so those calls are what keep a non-admin from seeing a page. Inside
 * the loader's `<Suspense>` the `forbidden()` streams after the shell, so the status is 200 and the
 * `system/forbidden.tsx` panel replaces the page's skeleton inside the system frame.
 */
export async function requireSystemAdmin() {
    const session = await requireSession();
    if (session.user.role !== "admin") forbidden();
    return { user: session.user };
}
