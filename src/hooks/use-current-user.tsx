/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ReactNode, useEffect, useState } from "react";

import { usePrefetchQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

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
 * The promises a `CurrentUserProvider` has started the queries on. A first render that React
 * discards and retries (a child suspending with no boundary in between) runs the `useState`
 * initialiser again, and must not drop the queries the discarded attempt started on the same
 * promise.
 */
const seededPromises = new WeakSet<Promise<CurrentUserData>>();

/**
 * The refreshed promises a `CurrentUserProvider` has written to the cache. Each is applied at most
 * once: with `cacheComponents`, Next keeps recently visited routes in `<Activity>`, and a hidden
 * route's effects re-run on re-show with the same props, which must not write an old promise's
 * values over newer ones.
 */
const appliedPromises = new WeakSet<Promise<CurrentUserData>>();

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
 * Mounting removes both keys first if they're already cached. Leaving the authenticated tree
 * unmounts the provider but keeps the cache: a session that expired leaves `null` cached on the
 * way to sign-in, and signing in again (or as someone else) remounts the provider with a fresh
 * promise that `usePrefetchQuery` alone would ignore. On a first load the keys don't exist yet, so
 * nothing is removed, on the server or while hydrating. One cost: entering the authenticated tree
 * from a public page that already had the session cached now suspends briefly, until the layout's
 * promise arrives.
 *
 * `usePrefetchQuery` does nothing once a key exists, so a new promise, from a `router.refresh()`
 * re-rendering the layout, is applied separately: after the first render, each new promise's value
 * is written to both keys when it resolves, unless a newer promise has arrived by then, and at most
 * once, so a route Next restores from `<Activity>` doesn't write its old values over newer ones. A
 * rejected one is ignored: it rejects with the session gate's redirect, which the gate's own hole
 * throws.
 *
 * The provider doesn't need a `dehydrate()`: the layout only creates the promise, and React Query
 * reads the clock when a query gets data, at request time. It doesn't rely on any other
 * hydration of the two keys: the layout has no `HydrateClient`. A page's own `HydrateClient` can
 * still dehydrate them, and that's harmless.
 */
export function CurrentUserProvider({
    currentUser,
    children,
}: {
    currentUser: Promise<CurrentUserData>;
    children: ReactNode;
}) {
    const queryClient = useQueryClient();
    // Before starting the queries, drop cached copies this promise didn't start, so they start
    // pending on it. Runs on the first render only.
    useState(() => {
        if (seededPromises.has(currentUser)) return;
        seededPromises.add(currentUser);
        queryClient.removeQueries({ queryKey: sessionQueryOptions().queryKey, exact: true });
        queryClient.removeQueries({
            queryKey: trpc.settings.getUserSettings.queryOptions().queryKey,
            exact: true,
        });
    });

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

    // The first render's promise is the one `usePrefetchQuery` already started both queries on.
    const [initialCurrentUser] = useState(currentUser);
    useEffect(() => {
        if (currentUser === initialCurrentUser || appliedPromises.has(currentUser)) return;

        let superseded = false;
        currentUser.then(
            (u) => {
                if (superseded || appliedPromises.has(currentUser)) return;
                appliedPromises.add(currentUser);
                queryClient.setQueryData(sessionQueryOptions().queryKey, u.session);
                queryClient.setQueryData(
                    trpc.settings.getUserSettings.queryOptions().queryKey,
                    u.settings,
                );
            },
            () => {},
        );
        return () => {
            superseded = true;
        };
    }, [currentUser, initialCurrentUser, queryClient]);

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
