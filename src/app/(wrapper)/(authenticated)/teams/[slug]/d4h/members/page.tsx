/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h/members
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HModule_TeamMembers_List } from "@/modules/d4h/components/members/team-members-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Members ${TITLE_SEPARATOR} D4H` };

/** The members of the team's linked D4H team. */
export default async function Team_D4H_Members_Page(props: PageProps<"/teams/[slug]/d4h/members">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;

    const teamId = team.d4h.d4hTeamId;

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listTeamMembers.queryOptions({ organizationId: organization.id, teamId }));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HModule_TeamMembers_List teamId={teamId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
