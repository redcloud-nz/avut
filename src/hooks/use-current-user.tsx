/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ReactNode } from "react";

import { usePrefetchQuery, useSuspenseQuery } from "@tanstack/react-query";

import { sessionQueryOptions, type SessionData } from "@/client/auth-queries";
import type { UserSettings } from "@/lib/schemas/user-settings";
import { trpc } from "@/trpc/client";

/**
 * The signed-in user, as the authenticated layout resolves it.
 *
 * Both values are the tRPC procedures' outputs (`user.getSession`, `settings.getUserSettings`),
 * never better-auth's raw session: the resolved value is serialized into the page, and the raw
 * session carries its token.
 */
export interface CurrentUserData {
    session: SessionData;
    settings: UserSettings;
}

/**
 * Puts the current user's queries into the cache, pending, before anything below renders.
 *
 * Takes a promise the authenticated layout doesn't await, so the layout doesn't hold up the
 * frame. During its own render it starts each query with `usePrefetchQuery`, whose query
 * function is just the server's promise. So every key exists, pending, before any child renders:
 * readers use the ordinary query options, wait on the same promise, and never fetch on their own.
 * Later refetches use the real query function, which the readers supply. `retry: false`: a
 * rejected promise stays rejected, so retrying it would only delay the error.
 *
 * No `dehydrate()` on the server, so no `Date.now()` during prerendering: the layout only creates
 * the promise. React Query reads the clock when a query gets data, which is when the promise
 * resolves, at request time.
 */
export function CurrentUserProvider({
    currentUser,
    children,
}: {
    currentUser: Promise<CurrentUserData>;
    children: ReactNode;
}) {
    usePrefetchQuery({
        ...sessionQueryOptions(),
        queryFn: () => Promise.resolve(currentUser).then((u) => u.session),
        retry: false,
    });
    usePrefetchQuery({
        ...trpc.settings.getUserSettings.queryOptions(),
        queryFn: () => Promise.resolve(currentUser).then((u) => u.settings),
        retry: false,
    });

    return children;
}

/**
 * The signed-in user, or `null` when there's none, read with suspense.
 *
 * Inside the authenticated tree the session query is streamed in pending (`CurrentUserProvider`),
 * so read it with suspense: this, or `useSuspenseQuery(sessionQueryOptions())` when you need the
 * session itself (its `impersonatedBy`, say). React Query's rule for a query streamed in pending
 * is to read it with suspense: a plain `useQuery` renders its pending state on the server, then
 * finds the data already there when it hydrates, a mismatch. `useSession()` stays for the two
 * readers that need its pending and error states, `SessionWatcher` and `SignOut` (lint).
 */
export function useCurrentUser() {
    return useSuspenseQuery(sessionQueryOptions()).data?.user ?? null;
}
