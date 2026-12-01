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
 * - `NOT_FOUND` → `notFound()`, `FORBIDDEN` → `forbidden()`.
 * - `UNAUTHORIZED` → `requireSession()`: the sign-in redirect, or the closed-account screen. With
 *   the session gate in a `Suspense` of its own, a page's loader can see a stale session before
 *   the gate does, and this gives the same response whichever of the two lands first.
 *
 * Anything else, including an `UNAUTHORIZED` whose session turns out to be valid, returns.
 */
export async function interruptForTRPCError(error: unknown): Promise<void> {
    if (!(error instanceof TRPCError)) return;

    if (error.code === "NOT_FOUND") notFound();
    if (error.code === "FORBIDDEN") forbidden();
    if (error.code === "UNAUTHORIZED") await requireSession();
}
