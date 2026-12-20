/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/personnel
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { AdminModule_Personnel_List } from "@/modules/org-admin/components/personnel/personnel-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/personnel">;

export const instant = true;

export const metadata = {
    title: `Personnel`,
};

export default function AdminModule_PersonnelList_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="Personnel" />}>
                    <PersonnelLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function PersonnelLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.personnel.listPersonnel.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <AdminModule_Personnel_List organization={organization} />
        </HydrateClient>
    );
}
