/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/groups
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { SystemAdmin_Groups_List } from "@/modules/system-admin/components/groups/groups-list";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: `Groups`,
};

export default function SystemAdmin_Groups_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Groups" actions={1} />}>
                <SystemAdmin_Groups_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_Groups_Loader() {
    await requireSystemAdmin();

    prefetch(trpc.organizationGroups.listGroups.queryOptions());

    return (
        <HydrateClient>
            <SystemAdmin_Groups_List />
        </HydrateClient>
    );
}
