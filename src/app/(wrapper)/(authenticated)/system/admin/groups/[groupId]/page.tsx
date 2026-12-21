/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/groups/[groupId]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { OrganizationGroupId } from "@/lib/schemas/organization-group";
import { SystemAdmin_Group_Content } from "@/modules/system-admin/components/groups/group-content";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/system/admin/groups/[groupId]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    await requireSystemAdmin();

    const { groupId: raw } = await props.params;
    const groupId = OrganizationGroupId.parse(raw) ?? notFound();

    const group = await fetchQuery(trpc.organizationGroups.getGroup.queryOptions({ groupId }));

    return {
        title: `${group.name} ${TITLE_SEPARATOR} Groups`,
    };
}

export default function SystemAdmin_Group_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={0} />}>
                <SystemAdmin_Group_Loader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_Group_Loader({ params }: Pick<Props, "params">) {
    await requireSystemAdmin();

    const { groupId: raw } = await params;
    const groupId = OrganizationGroupId.parse(raw) ?? notFound();

    await fetchQuery(trpc.organizationGroups.getGroup.queryOptions({ groupId }));

    return (
        <HydrateClient>
            <SystemAdmin_Group_Content groupId={groupId} />
        </HydrateClient>
    );
}
