/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import "server-only";

import { connection } from "next/server";
import { cache, type ReactNode } from "react";

import {
    defaultShouldDehydrateQuery,
    dehydrate,
    HydrationBoundary,
    matchQuery,
    type FetchInfiniteQueryOptions,
    type FetchQueryOptions,
    type QueryKey,
} from "@tanstack/react-query";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";

import { createTrpcContext } from "@/server/trpc-context";

import { makeQueryClient } from "./query-client";
import { appRouter } from "./routers/_app";
import { interruptForTRPCError } from "./trpc-error-interrupts";

/**
 * The request-scoped query client for server components.
 *
 * React `cache` is the whole trick: a page's `prefetch` and the `HydrateClient` that
 * dehydrates it have to be handed the same instance, or the payload ships empty.
 *
 * Distinct from `getQueryClient` in `@/trpc/client`, which is the browser singleton (and a
 * fresh instance per SSR render). Do not swap one for the other.
 */
export const getServerQueryClient = cache(makeQueryClient);

/**
 * Server-side tRPC proxy.
 *
 * Calls the router in-process rather than over HTTP, so the request's cookies come from
 * `next/headers` instead of being dropped by a loopback fetch. Query keys match those the
 * client proxy produces, which is what lets a prefetch here satisfy a `useSuspenseQuery`
 * there.
 *
 * Never use the `trpc` export from `@/trpc/client` in a server component — on the server its
 * `queryFn` fails every call (see `serverRenderLink`).
 */
export const trpc = createTRPCOptionsProxy({
    ctx: createTrpcContext,
    router: appRouter,
    queryClient: getServerQueryClient,
});

/**
 * Warm the request-scoped cache.
 *
 * Deliberately not awaited, and never throws: server render does not block on it, and a
 * failure surfaces on the client, where `describeError` renders it. When a server component
 * actually needs the value — a page title, a breadcrumb — call
 * `getServerQueryClient().fetchQuery(...)` instead, which awaits and throws.
 *
 * Starts the query only once `connection()` has made the render request-time. React Query stamps
 * a settled query with `Date.now()`, and in dev Next abandons a cold first render pass part-way,
 * aborting whatever is in flight: a query started during the static stage then fails there, and
 * Cache Components flags the stamp as an unstable value read while prerendering (#427). Waiting
 * costs nothing: the procedure couldn't run sooner anyway, as `createTrpcContext` awaits
 * `getSession()`, which awaits `connection()`. The query still starts before `HydrateClient`'s
 * own `await connection()` resumes, so it dehydrates as pending and streams to the client as
 * before.
 */
export function prefetch<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
    queryOptions: FetchQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
) {
    const queryClient = getServerQueryClient();
    void afterConnection(() => queryClient.prefetchQuery(queryOptions));
}

/**
 * `prefetch` for an infinite query: warms the first page only.
 *
 * Same contract as `prefetch` — not awaited, never throws. The client's
 * `useSuspenseInfiniteQuery` must pass the same input (the cursor aside) so the keys match.
 */
export function prefetchInfinite<
    TQueryFnData,
    TError,
    TData,
    TQueryKey extends QueryKey,
    TPageParam,
>(queryOptions: FetchInfiniteQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam>) {
    const queryClient = getServerQueryClient();
    void afterConnection(() => queryClient.prefetchInfiniteQuery(queryOptions));
}

/**
 * Run `start` once the render is request-time, swallowing any failure so a prefetch never throws.
 * `connection()` rejects when its render is abandoned, and throws inside `after()` or `"use cache"`.
 */
async function afterConnection(start: () => Promise<void>) {
    try {
        await connection();
    } catch {
        return;
    }
    await start();
}

/**
 * Await a query on the server, translating tRPC's error codes into Next's interrupts.
 *
 * Use this rather than `getServerQueryClient().fetchQuery(...)` directly. A `TRPCError`
 * thrown from a server component reaches the client error boundary with its class dropped
 * and, in production, its message replaced — so a NOT_FOUND would render as a generic
 * failure instead of the 404 page. Interrupts survive that boundary intact. NOT_FOUND,
 * FORBIDDEN and UNAUTHORIZED map as `interruptForTRPCError` describes; anything else rethrows.
 *
 * The result lands in the request-scoped cache, so a later `prefetch` of the same key is a
 * hit rather than a second round trip.
 */
export async function fetchQuery<TQueryFnData, TError, TData, TQueryKey extends QueryKey>(
    queryOptions: FetchQueryOptions<TQueryFnData, TError, TData, TQueryKey>,
): Promise<TData> {
    // Request-time first, for the reason `prefetch` gives.
    await connection();

    try {
        return await getServerQueryClient().fetchQuery(queryOptions);
    } catch (error) {
        await interruptForTRPCError(error);
        throw error;
    }
}

/**
 * Dehydrate whatever the request-scoped client holds into a boundary the client picks up.
 *
 * Nesting is additive and safe. Note that in RSC a layout's body runs before its page's
 * body, so a `HydrateClient` in a layout captures only what that layout prefetched — a page
 * that prefetches needs its own.
 *
 * Pass `queryKeys` to dehydrate only the queries under those keys (prefix match), for a layout
 * whose page renders in parallel with it. Without them, a layout dehydrates whatever its page has
 * in flight at that moment too: a page's `fetchQuery` that then fails (a `notFound()` record) left
 * a pending query in the layout's payload that rejected on the client ("A query that was
 * dehydrated as pending ended up rejecting").
 *
 * `dehydrate()` stamps each query with `dataUpdatedAt` (`Date.now()`), which Cache Components
 * flags as an unstable value if it's evaluated while building the static prerender shell.
 * The `connection()` call forces this component to run at request time regardless of where
 * an ancestor boundary happens to sit, rather than relying on every call site nesting it
 * correctly under a `<Suspense>`.
 */
export async function HydrateClient({
    children,
    queryKeys,
}: {
    children: ReactNode;
    queryKeys?: QueryKey[];
}) {
    await connection();

    const queryClient = getServerQueryClient();
    const shouldDehydrateQuery =
        queryClient.getDefaultOptions().dehydrate?.shouldDehydrateQuery ??
        defaultShouldDehydrateQuery;

    const state = dehydrate(
        queryClient,
        queryKeys && {
            shouldDehydrateQuery: (query) =>
                queryKeys.some((queryKey) => matchQuery({ queryKey }, query)) &&
                shouldDehydrateQuery(query),
        },
    );

    return <HydrationBoundary state={state}>{children}</HydrationBoundary>;
}
