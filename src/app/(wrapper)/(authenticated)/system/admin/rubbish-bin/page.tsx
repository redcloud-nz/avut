/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/rubbish-bin
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { SystemAdmin_RubbishBin_List } from "@/modules/system-admin/components/rubbish-bin-list";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: `Rubbish`,
};

export default function SystemAdmin_RubbishBin_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Rubbish" />}>
                <SystemAdmin_RubbishBin_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_RubbishBin_Loader() {
    await requireSystemAdmin();

    prefetch(trpc.users.listDeletedUsers.queryOptions());

    return (
        <HydrateClient>
            <SystemAdmin_RubbishBin_List />
        </HydrateClient>
    );
}
