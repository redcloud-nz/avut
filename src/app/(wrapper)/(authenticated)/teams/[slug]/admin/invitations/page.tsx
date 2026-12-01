/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin/invitations
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TeamAdmin_Invitations_List } from "@/modules/team-admin/components/invitations-list";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Invitations" };

export default async function TeamAdmin_Invitations_Page(
    props: PageProps<"/teams/[slug]/admin/invitations">,
) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids; it guards
    // nothing, since `listTeamInvitations` checks `member: ["update"]` itself.
    const { organization, team } = await requireTeam(slug);
    const ids = { organizationId: organization.id, teamId: team.id };

    prefetch(trpc.teams.getTeam.queryOptions(ids));
    prefetch(trpc.invitations.listTeamInvitations.queryOptions(ids));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <TeamAdmin_Invitations_List />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
