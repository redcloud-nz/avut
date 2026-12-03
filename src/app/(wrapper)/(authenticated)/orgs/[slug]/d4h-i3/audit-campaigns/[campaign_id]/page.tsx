/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_AuditCampaign_Content } from "@/modules/d4h-i3/components/audit-campaigns/campaign-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, campaign_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const organization = await getOrganizationBySlug(slug);

    const campaignId = I3AuditCampaignId.schema.parse(campaign_id);
    const campaign = await fetchQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    return { title: `${campaign.name} ${TITLE_SEPARATOR} Audit Campaigns` };
}

// Unlinked and for system admins only: `i3AuditCampaigns` refuses anyone else.
export default async function D4HI3Module_AuditCampaign_Page(props: Props) {
    const { slug, campaign_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    const campaignId = I3AuditCampaignId.schema.parse(campaign_id);

    prefetch(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_AuditCampaign_Content campaignId={campaignId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
