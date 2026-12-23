/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/differences
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_AuditCampaignDifferences } from "@/modules/d4h-i3/components/audit-campaigns/campaign-differences";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/differences">;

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
        title: `${campaign.name} Differences from D4H ${TITLE_SEPARATOR} Audit Campaigns`,
    };
}

// The procedures check `i3Audit: view`, so this page doesn't.
export default function D4HI3Module_AuditCampaignDifferences_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Differences from D4H"
                        breadcrumbs={2}
                        mainCards={2}
                        secondaryCards={0}
                    />
                }
            >
                <AuditCampaignDifferencesLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditCampaignDifferencesLoader({ params }: Pick<Props, "params">) {
    const { slug, campaign_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    // `listCampaignDifferences` isn't prefetched: it reads D4H live with the caller's token, and when
    // there's none its PRECONDITION_FAILED has to reach the client, which shows the no-token alert.
    await fetchQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_AuditCampaignDifferences campaignId={campaignId} />
        </HydrateClient>
    );
}
