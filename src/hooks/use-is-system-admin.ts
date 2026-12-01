/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";

/**
 * Whether the signed-in user is a system admin (Better Auth `admin` plugin, `user.role ===
 * "admin"`). Reads `user.getSession`, which the authenticated layout awaits before rendering, so
 * it doesn't suspend there.
 */
export function useIsSystemAdmin(): boolean {
    const { data: session } = useSuspenseQuery(sessionQueryOptions());
    return session?.user.role === "admin";
}
