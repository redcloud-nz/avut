/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it, vi } from "vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";

import { CurrentUserProvider, type CurrentUserData } from "./use-current-user";

vi.mock("@/client/auth-queries", () => ({
    sessionQueryOptions: () => ({ queryKey: ["session"], queryFn: vi.fn() }),
}));
vi.mock("@/trpc/client", () => ({
    trpc: {
        settings: {
            getUserSettings: {
                queryOptions: () => ({ queryKey: ["settings"], queryFn: vi.fn() }),
            },
        },
    },
}));

function user(name: string): CurrentUserData {
    return {
        session: { user: { name } } as unknown as CurrentUserData["session"],
        settings: { name } as unknown as CurrentUserData["settings"],
    };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
}

function setup(first: Promise<CurrentUserData>, queryClient = new QueryClient()) {
    const tree = (currentUser: Promise<CurrentUserData>) => (
        <QueryClientProvider client={queryClient}>
            <CurrentUserProvider currentUser={currentUser}>{null}</CurrentUserProvider>
        </QueryClientProvider>
    );
    const { rerender } = render(tree(first));
    return { queryClient, rerender: (next: Promise<CurrentUserData>) => rerender(tree(next)) };
}

describe("CurrentUserProvider", () => {
    it("starts both queries on the first promise", async () => {
        const { queryClient } = setup(Promise.resolve(user("Ada")));

        await waitFor(() =>
            expect(queryClient.getQueryData(["session"])).toEqual(user("Ada").session),
        );
        expect(queryClient.getQueryData(["settings"])).toEqual(user("Ada").settings);
    });

    it("starts both queries on the first promise when a remount finds them cached", async () => {
        // Left over from before the provider unmounted: signed out, or signed in as someone else.
        const queryClient = new QueryClient();
        queryClient.setQueryData(["session"], null);
        queryClient.setQueryData(["settings"], user("Ada").settings);

        const next = deferred<CurrentUserData>();
        setup(next.promise, queryClient);

        expect(queryClient.getQueryState(["session"])?.status).toBe("pending");
        expect(queryClient.getQueryState(["settings"])?.status).toBe("pending");

        await act(async () => next.resolve(user("Grace")));

        expect(queryClient.getQueryData(["session"])).toEqual(user("Grace").session);
        expect(queryClient.getQueryData(["settings"])).toEqual(user("Grace").settings);
    });

    it("applies a new promise, as a router.refresh() brings, to both keys", async () => {
        const { queryClient, rerender } = setup(Promise.resolve(user("Ada")));
        await waitFor(() =>
            expect(queryClient.getQueryData(["session"])).toEqual(user("Ada").session),
        );

        rerender(Promise.resolve(user("Grace")));

        await waitFor(() =>
            expect(queryClient.getQueryData(["session"])).toEqual(user("Grace").session),
        );
        expect(queryClient.getQueryData(["settings"])).toEqual(user("Grace").settings);
    });

    it("ignores a promise superseded before it resolves", async () => {
        const { queryClient, rerender } = setup(Promise.resolve(user("Ada")));
        await waitFor(() =>
            expect(queryClient.getQueryData(["session"])).toEqual(user("Ada").session),
        );

        const stale = deferred<CurrentUserData>();
        rerender(stale.promise);
        rerender(Promise.resolve(user("Grace")));
        await waitFor(() =>
            expect(queryClient.getQueryData(["session"])).toEqual(user("Grace").session),
        );

        await act(async () => stale.resolve(user("Stale")));

        expect(queryClient.getQueryData(["session"])).toEqual(user("Grace").session);
        expect(queryClient.getQueryData(["settings"])).toEqual(user("Grace").settings);
    });
});
