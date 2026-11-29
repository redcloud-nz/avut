/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { D4HModule_Team_Content } from "@/modules/d4h/components/teams/team-content";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "D4H" };

/** The team's D4H overview: its linked D4H team's details and links to its sections. */
export default async function Team_D4H_Page(props: PageProps<"/teams/[slug]/d4h">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;

    const teamId = team.d4h.d4hTeamId;

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    // The Open in D4H button's URL, so it renders with the page.
    prefetch(
        trpc.d4hApi.getD4HWebUrl.queryOptions({
            organizationId: organization.id,
            record: "team",
            id: teamId,
            teamId,
        }),
    );

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HModule_Team_Content teamId={teamId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
