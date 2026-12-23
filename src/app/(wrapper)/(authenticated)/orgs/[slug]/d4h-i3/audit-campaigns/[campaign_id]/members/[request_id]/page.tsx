/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditCampaignId, I3AuditRequestId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_AuditCampaign_RequestAudit_Content } from "@/modules/d4h-i3/components/audit-campaigns/request-audit-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, campaign_id, request_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const requestId = I3AuditRequestId.parse(request_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const form = await fetchQuery(
        trpc.i3AuditCampaigns.getRequestForm.queryOptions({
            organizationId: organization.id,
            requestId,
        }),
    );
    // Another campaign's member: the page renders the 404.
    if (form.campaign.id !== campaignId) return {};

    return { title: `${form.memberName} ${TITLE_SEPARATOR} Audit Campaigns` };
}

// The procedures check `i3Audit: update`, so this page doesn't.
export default function D4HI3Module_AuditCampaign_RequestAudit_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={2} mainCards={1} secondaryCards={0} />
                }
            >
                <RequestAuditLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function RequestAuditLoader({ params }: Pick<Props, "params">) {
    const { slug, campaign_id, request_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const campaignId = I3AuditCampaignId.parse(campaign_id) ?? notFound();
    const requestId = I3AuditRequestId.parse(request_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    // Lands in the request-scoped cache, so the content's `getRequestForm` read is a hit.
    const form = await fetchQuery(
        trpc.i3AuditCampaigns.getRequestForm.queryOptions({
            organizationId: organization.id,
            requestId,
        }),
    );
    // The member isn't in the URL's campaign.
    if (form.campaign.id !== campaignId) notFound();

    return (
        <HydrateClient>
            <D4HI3Module_AuditCampaign_RequestAudit_Content requestId={requestId} />
        </HydrateClient>
    );
}
