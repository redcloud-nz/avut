/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin/users
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { TeamAdmin_Users_List } from "@/modules/team-admin/components/users-list";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Users" };

export default async function TeamAdmin_Users_Page(props: PageProps<"/teams/[slug]/admin/users">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids and roles; it
    // guards nothing, since `listTeamUsers` checks `member: ["view"]` itself.
    const { organization, team, roles } = await requireTeam(slug);
    const ids = { organizationId: organization.id, teamId: team.id };

    prefetch(trpc.teams.getTeam.queryOptions(ids));
    prefetch(trpc.teamUsers.listTeamUsers.queryOptions(ids));
    // The Invitations tab, for those who can see it.
    if (hasAnyRoleWithPermissions(roles, { member: ["update"] })) {
        prefetch(trpc.invitations.listTeamInvitations.queryOptions(ids));
    }

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <TeamAdmin_Users_List />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
