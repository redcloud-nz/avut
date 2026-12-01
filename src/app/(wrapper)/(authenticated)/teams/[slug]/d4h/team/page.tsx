/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h/team
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HModule_Team_Content } from "@/modules/d4h/components/teams/team-content";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Team ${TITLE_SEPARATOR} D4H` };

/** The team's linked D4H team: its details and Open in D4H. */
export default async function Team_D4H_Team_Page(props: PageProps<"/teams/[slug]/d4h/team">) {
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
