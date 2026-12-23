/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { notFound } from "next/navigation";
import { connection } from "next/server";

import { playgroundFlag } from "@/lib/flags";

/**
 * The playground's flag-only gate, called first in each page's loader (inside the page's
 * `<Suspense>`, so the frame stays static). Not a settings-gated module, so there is no
 * `settings.modules.*.enabled` check: when the flag is on, any signed-in org member can reach
 * the playground, and pages add their own `<Protect>` where needed. When it's off, every
 * playground URL is not found: the not-found streams inside the page's frame, so the response is
 * still HTTP 200.
 */
export async function requirePlayground() {
    // Flag evaluation reads the clock, which Cache Components rejects until the render is
    // marked request-time.
    await connection();
    if (!(await playgroundFlag())) notFound();
}
