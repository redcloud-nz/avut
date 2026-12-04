/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audit-campaigns
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_AuditCampaignList } from "@/modules/d4h-i3/components/audit-campaigns/campaign-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Audit Campaigns ${TITLE_SEPARATOR} D4H I3` };

/** The team's audit campaigns. `i3AuditCampaigns` checks the caller's org roles. */
export default async function Team_D4HI3_AuditCampaignList_Page(
    props: PageProps<"/teams/[slug]/d4h-i3/audit-campaigns">,
) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    prefetch(
        trpc.i3AuditCampaigns.listCampaigns.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_AuditCampaignList teamId={team.id} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
