/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audit-campaigns
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_AuditCampaignList } from "@/modules/d4h-i3/components/audit-campaigns/campaign-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/audit-campaigns">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Audit Campaigns ${TITLE_SEPARATOR} D4H I3` };

/** The team's audit campaigns. `i3AuditCampaigns` checks the caller's org roles. */
export default function Team_D4HI3_AuditCampaignList_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Audit Campaigns" actions={1} />}>
                <AuditCampaignListLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditCampaignListLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    prefetch(
        trpc.i3AuditCampaigns.listCampaigns.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_AuditCampaignList teamId={team.id} />
        </HydrateClient>
    );
}
