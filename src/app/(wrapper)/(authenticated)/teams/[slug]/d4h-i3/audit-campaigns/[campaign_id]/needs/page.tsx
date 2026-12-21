/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_AuditCampaignNeeds } from "@/modules/d4h-i3/components/audit-campaigns/campaign-needs";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

const FALLBACK_TITLE = `Needs Report ${TITLE_SEPARATOR} Audit Campaigns`;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, campaign_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h, id: teamId } = await getTeamBySlug(slug);
    if (!d4h) return { title: FALLBACK_TITLE };

    // D4H I3 off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return { title: FALLBACK_TITLE };

    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const campaign = await fetchQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );
    // Another team's campaign: the page renders the 404.
    if (campaign.team.id !== teamId) return { title: FALLBACK_TITLE };

    // The team layout's title template adds the team's name.
    return {
        title: `${campaign.name} Needs Report ${TITLE_SEPARATOR} Audit Campaigns`,
    };
}

/** A team campaign's needs report. `i3AuditCampaigns` checks the caller's org roles. */
export default function Team_D4HI3_AuditCampaignNeeds_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaList_Skeleton title="Needs Report" breadcrumbs={2} actions={1} />
                }
            >
                <AuditCampaignNeedsLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditCampaignNeedsLoader({ params }: Pick<Props, "params">) {
    const { slug, campaign_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const organizationId = organization.id;

    // Lands in the request-scoped cache, so the content's `getCampaign` read is a hit.
    const campaign = await fetchQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({ organizationId, campaignId }),
    );
    // Another team's campaign isn't shown from this one.
    if (campaign.team.id !== team.id) notFound();

    prefetch(trpc.i3AuditCampaigns.getNeedsReport.queryOptions({ organizationId, campaignId }));

    return (
        <HydrateClient>
            <D4HI3Module_AuditCampaignNeeds campaignId={campaignId} />
        </HydrateClient>
    );
}
