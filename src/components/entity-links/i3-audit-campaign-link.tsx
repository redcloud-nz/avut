/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useScopedRoute } from "@/hooks/use-scoped-route";
import { I3AuditCampaignRef } from "@/lib/schemas/i3-audit";

import { EntityLink } from "./entity-link";

export type I3AuditCampaignLinkProps = {
    campaign: I3AuditCampaignRef;
};

/** Links to the audit campaign's page in the current scope: the org's or the team's. */
export function I3AuditCampaignLink({ campaign }: I3AuditCampaignLinkProps) {
    const scopedRoute = useScopedRoute();

    return (
        <EntityLink
            href={scopedRoute(
                {
                    organization: "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]",
                    team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]",
                },
                { campaign_id: campaign.id },
            )}
            title={campaign.name}
            type="Audit Campaign"
        />
    );
}
