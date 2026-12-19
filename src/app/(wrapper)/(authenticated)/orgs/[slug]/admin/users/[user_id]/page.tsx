/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/users/[user_id]
 */

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { UserId } from "@/lib/schemas/user";
import { AdminModule_User_Content } from "@/modules/org-admin/components/users/user-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/users/[user_id]">;

export const instant = true;

export default function AdminModule_User_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton />}>
                    <UserLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function UserLoader({ params }: Pick<Props, "params">) {
    const { slug, user_id } = await params;
    const userId = UserId.parse(user_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.organizations.listMembers.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.users.getLinkedPerson.queryOptions({ organizationId: organization.id, userId }));
    prefetch(
        trpc.teamUsers.listUserTeams.queryOptions({ organizationId: organization.id, userId }),
    );

    return (
        <HydrateClient>
            <AdminModule_User_Content userId={userId} />
        </HydrateClient>
    );
}
