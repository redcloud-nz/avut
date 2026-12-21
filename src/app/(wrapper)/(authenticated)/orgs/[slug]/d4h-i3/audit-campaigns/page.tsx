/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audit-campaigns
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { D4HI3Module_AuditCampaignList } from "@/modules/d4h-i3/components/audit-campaigns/campaign-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audit-campaigns">;

export const instant = true;

export const metadata = {
    title: "Audit Campaigns",
};

// The procedures check `i3Audit: view`, so this page doesn't.
export default function D4HI3Module_AuditCampaignList_Page(props: Props) {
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
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.i3AuditCampaigns.listCampaigns.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HI3Module_AuditCampaignList />
        </HydrateClient>
    );
}
