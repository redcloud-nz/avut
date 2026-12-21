/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/settings/organizations
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { UserSettings_Organizations_List } from "@/modules/user-settings/components/organizations-list";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: "Organisations",
};

export default function UserSettings_Organizations_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Organisations" />}>
                <UserSettings_Organizations_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** Loads the user's memberships. */
async function UserSettings_Organizations_Loader() {
    prefetch(trpc.user.listMemberships.queryOptions());

    return (
        <HydrateClient>
            <UserSettings_Organizations_List />
        </HydrateClient>
    );
}
