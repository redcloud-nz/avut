/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_AuditCampaignNeeds } from "@/modules/d4h-i3/components/audit-campaigns/campaign-needs";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/needs">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, campaign_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const campaign = await fetchQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    return {
        title: `${campaign.name} Needs Report ${TITLE_SEPARATOR} Audit Campaigns`,
    };
}

// The procedures check `i3Audit: view`, so this page doesn't.
export default function D4HI3Module_AuditCampaignNeeds_Page(props: Props) {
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
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);
    const organizationId = organization.id;

    await fetchQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({ organizationId, campaignId }),
    );
    prefetch(trpc.i3AuditCampaigns.getNeedsReport.queryOptions({ organizationId, campaignId }));

    return (
        <HydrateClient>
            <D4HI3Module_AuditCampaignNeeds campaignId={campaignId} />
        </HydrateClient>
    );
}
