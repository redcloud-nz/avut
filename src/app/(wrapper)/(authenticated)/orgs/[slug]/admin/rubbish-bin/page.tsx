/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin/rubbish-bin
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { AdminModule_Trash_List } from "@/modules/org-admin/components/trash/trash-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/rubbish-bin">;

export const instant = true;

export const metadata = {
    title: `Rubbish`,
};

export default function AdminModule_Trash_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Rubbish" />}>
                <TrashLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function TrashLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.trash.listTrash.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <AdminModule_Trash_List />
        </HydrateClient>
    );
}
