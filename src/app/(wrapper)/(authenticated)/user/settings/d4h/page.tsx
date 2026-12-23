/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/settings/d4h
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { UserSettings_D4HAccessTokens_List } from "@/modules/user-settings/components/d4h-access-tokens-list";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: "D4H",
};

export default function UserSettings_D4H_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="D4H" actions={1} />}>
                <UserSettings_D4H_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** Loads the user's personal access tokens, and the memberships the Add dialog offers. */
async function UserSettings_D4H_Loader() {
    prefetch(trpc.d4hAccessTokens.listPersonalAccessTokens.queryOptions());
    prefetch(trpc.user.listMemberships.queryOptions());

    return (
        <HydrateClient>
            <UserSettings_D4HAccessTokens_List />
        </HydrateClient>
    );
}
