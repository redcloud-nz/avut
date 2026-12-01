/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/teams/[team_id]/users
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TeamId } from "@/lib/schemas/team";
import { AdminModule_TeamUsers_List } from "@/modules/org-admin/components/teams/team-users-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/admin/teams/[team_id]/users`>;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, team_id } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    const teamId = TeamId.schema.parse(team_id);
    const team = await fetchQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );

    return {
        title: `Users of Team: ${team.name}`,
        description: `The users with access to the team "${team.name}" in the organization "${organization.name}".`,
    };
}

export default async function AdminModule_Team_Users_Page(props: Props) {
    const { slug, team_id } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    const teamId = TeamId.schema.parse(team_id);

    // `listTeamUsers` checks `member: ["view"]` itself, so it guards the page.
    prefetch(trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }));
    prefetch(
        trpc.teamUsers.listTeamUsers.queryOptions({ organizationId: organization.id, teamId }),
    );

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <AdminModule_TeamUsers_List teamId={teamId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
