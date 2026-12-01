/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";

/**
 * The signed-in user, or `null` when there's none, read with suspense.
 *
 * Inside the authenticated tree, read the session with suspense: this, or
 * `useSuspenseQuery(sessionQueryOptions())` when you need the session itself (its
 * `impersonatedBy`, say). React Query's rule for a query streamed in pending is to read it with
 * suspense: a plain `useQuery` renders its pending state on the server, then finds the data
 * already there when it hydrates, a mismatch. `useSession()` stays for the two readers that need its pending and error states,
 * `SessionWatcher` and `SignOut` (lint).
 */
export function useCurrentUser() {
    return useSuspenseQuery(sessionQueryOptions()).data?.user ?? null;
}
