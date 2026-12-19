/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ReactNode, Suspense, useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Render `children` only in the browser, showing `fallback` during SSR and hydration.
 *
 * For subtrees that can't render on the server at all — TanStack DB's `useLiveSuspenseQuery`
 * has no server snapshot, and its collections fetch through the HTTP tRPC client, which carries
 * no session during SSR.
 */
export function ClientOnly({
    children,
    fallback = null,
}: {
    children: ReactNode;
    fallback?: ReactNode;
}) {
    const isClient = useSyncExternalStore(
        subscribe,
        () => true,
        () => false,
    );

    return isClient ? children : fallback;
}

/**
 * A `<Suspense>` that renders its children only in the browser, with the same `fallback` on the
 * server and while they load. For gated secondary data (a card behind `<Protect>`): the page's
 * loader doesn't prefetch it, so it fetches in the browser, and the server sends the fallback
 * rather than failing the read into a client retry.
 */
export function ClientSuspense({
    children,
    fallback,
}: {
    children: ReactNode;
    fallback: ReactNode;
}) {
    return (
        <ClientOnly fallback={fallback}>
            <Suspense fallback={fallback}>{children}</Suspense>
        </ClientOnly>
    );
}
