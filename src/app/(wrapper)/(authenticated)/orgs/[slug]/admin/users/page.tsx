/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/users
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { AdminModule_Users_List } from "@/modules/org-admin/components/users/users-list";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/users">;

export const instant = true;

export const metadata = {
    title: `Users`,
};

export default function AdminModule_Users_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="Users" />}>
                    <UsersLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

/**
 * The invitations are gated (`invitation: ["view"]`) but prefetched behind the same check,
 * unlike most gated data: they're rows and tab counts in the one list, not a section that could
 * load on its own.
 */
async function UsersLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and already loaded by the org layout. Only for the roles here: it
    // guards nothing, since `listMembers` checks `member: ["view"]` itself.
    const { organization, roles } = await requireOrganization(slug);

    prefetch(trpc.organizations.listMembers.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.users.listPersonLinks.queryOptions({ organizationId: organization.id }));
    if (hasAnyRoleWithPermissions(roles, { invitation: ["view"] })) {
        prefetch(
            trpc.invitations.listInvitations.queryOptions({ organizationId: organization.id }),
        );
    }

    return (
        <HydrateClient>
            <AdminModule_Users_List />
        </HydrateClient>
    );
}
