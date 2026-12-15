/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/issued-types
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_TeamIssuedTypes } from "@/modules/d4h-i3/components/issued-types/team-issued-types";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Issued Types ${TITLE_SEPARATOR} D4H I3` };

/** The equipment types issued to the members of the team's linked D4H team. */
export default async function Team_D4HI3_IssuedTypes_Page(
    props: PageProps<"/teams/[slug]/d4h-i3/issued-types">,
) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const teamId = team.d4h.d4hTeamId;

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listEquipmentCategories.queryOptions({ organizationId: organization.id }));
    prefetch(
        trpc.d4hApi.listTeamIssuedEquipment.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_TeamIssuedTypes teamId={teamId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
