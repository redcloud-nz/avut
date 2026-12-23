/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/organizations
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { SystemAdmin_Organizations_List } from "@/modules/system-admin/components/organizations/organizations-list";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: `Organizations`,
};

export default function SystemAdmin_Organizations_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Organisations" actions={1} />}>
                <SystemAdmin_Organizations_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_Organizations_Loader() {
    await requireSystemAdmin();

    prefetch(trpc.organizations.listOrganizations.queryOptions());

    return (
        <HydrateClient>
            <SystemAdmin_Organizations_List />
        </HydrateClient>
    );
}
