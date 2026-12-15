/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import "server-only";

import { forbidden, notFound } from "next/navigation";

import { TRPCError } from "@trpc/server";

import { requireSession } from "@/server/session";

/**
 * Turn a tRPC error a server component caught into the Next interrupt that means the same thing,
 * or return so the caller rethrows it.
 *
 * - `NOT_FOUND` → `notFound()`.
 * - `UNAUTHORIZED` → `requireSession()`: the sign-in redirect for a missing or stale session.
 * - `FORBIDDEN` → `requireSession()`, then `forbidden()`. A closed account (#296) fails every
 *   authenticated procedure with `FORBIDDEN`, not `UNAUTHORIZED`, and `requireSession()` sends it
 *   to the account-closed screen instead of a 403. A session that passes gets the 403.
 *
 * With the session gate in a `Suspense` of its own, a page's loader can see a stale session or a
 * closed account before the gate does. Going through `requireSession()` gives the gate's own
 * response whichever of the two lands first.
 *
 * Anything else, including an `UNAUTHORIZED` whose session turns out to be valid, returns.
 */
export async function interruptForTRPCError(error: unknown): Promise<void> {
    if (!(error instanceof TRPCError)) return;

    if (error.code === "NOT_FOUND") notFound();
    if (error.code === "FORBIDDEN") {
        await requireSession();
        forbidden();
    }
    if (error.code === "UNAUTHORIZED") await requireSession();
}
