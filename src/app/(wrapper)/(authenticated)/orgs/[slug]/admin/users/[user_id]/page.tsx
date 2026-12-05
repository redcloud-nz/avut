/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/users/[user_id]
 */

import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { UserId } from "@/lib/schemas/user";
import { AdminModule_User_Content } from "@/modules/org-admin/components/users/user-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// A server page, so the `?action=` dialogs on this page don't remount it: a client page that read
// its params with `use(props.params)` re-suspended and flashed the page spinner (#76). Everything the
// content component reads with `useSuspenseQuery` is prefetched here.
export default async function AdminModule_User_Page(
    props: PageProps<"/orgs/[slug]/admin/users/[user_id]">,
) {
    const { slug, user_id } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    const userId = UserId.schema.parse(user_id);

    prefetch(trpc.organizations.listMembers.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.users.getLinkedPerson.queryOptions({ organizationId: organization.id, userId }));
    prefetch(
        trpc.teamUsers.listUserTeams.queryOptions({ organizationId: organization.id, userId }),
    );

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <AdminModule_User_Content userId={userId} />
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}
