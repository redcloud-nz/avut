/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h/teams
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { D4HModule_Teams_List } from "@/modules/d4h/components/teams/d4h-teams-list";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata: Metadata = { title: `Teams ${TITLE_SEPARATOR} D4H` };

export default async function D4HModule_Teams_Page(props: PageProps<"/orgs/[slug]/d4h/teams">) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h"))) return null;
    const { organization, roles } = await requireOrganization(slug);

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.user.listTeamGrants.queryOptions());
    // The AVUT Team column shows only behind `team: ["view"]`, which `listTeams` requires.
    if (hasAnyRoleWithPermissions(roles, { team: ["view"] })) {
        prefetch(trpc.teams.listTeams.queryOptions({ organizationId: organization.id }));
    }

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HModule_Teams_List />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
