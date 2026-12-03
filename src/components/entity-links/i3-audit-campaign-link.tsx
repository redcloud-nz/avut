/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { I3AuditCampaignRef } from "@/lib/schemas/i3-audit";

import { EntityLink } from "./entity-link";

export type I3AuditCampaignLinkProps = {
    campaign: I3AuditCampaignRef;
};

/** Links to the audit campaign's page. */
export function I3AuditCampaignLink({ campaign }: I3AuditCampaignLinkProps) {
    const organization = useOrganization();

    return (
        <EntityLink
            href={route("/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]", {
                slug: organization.slug,
                campaign_id: campaign.id,
            })}
            title={campaign.name}
            type="Audit Campaign"
        />
    );
}
