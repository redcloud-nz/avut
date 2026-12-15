/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/users
 */

import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { AdminModule_Users_List } from "@/modules/org-admin/components/users/users-list";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: `Users`,
};

export default async function AdminModule_Users_Page(props: PageProps<"/orgs/[slug]/admin/users">) {
    const { slug } = await props.params;
    // Cached per request, and already loaded by the org layout. Only for the roles here: it
    // guards nothing, since `listMembers` checks `member: ["view"]` itself.
    const { organization, roles } = await requireOrganization(slug);

    prefetch(trpc.organizations.listMembers.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.users.listPersonLinks.queryOptions({ organizationId: organization.id }));
    // The Invitations tab, for those who can see it.
    if (hasAnyRoleWithPermissions(roles, { invitation: ["view"] })) {
        prefetch(
            trpc.invitations.listInvitations.queryOptions({ organizationId: organization.id }),
        );
    }

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <AdminModule_Users_List />
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}
