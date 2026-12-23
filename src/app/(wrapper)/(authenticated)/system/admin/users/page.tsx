/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/users
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { SystemAdmin_Users_List } from "@/modules/system-admin/components/users/users-list";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: `Users`,
};

export default function SystemAdmin_Users_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Users" />}>
                <SystemAdmin_Users_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_Users_Loader() {
    await requireSystemAdmin();

    prefetch(trpc.users.listUsers.queryOptions());

    return (
        <HydrateClient>
            <SystemAdmin_Users_List />
        </HydrateClient>
    );
}
