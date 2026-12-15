/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ChevronDownIcon } from "lucide-react";
import { Suspense } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { I3AuditLink } from "@/components/entity-links/i3-audit-link";
import { Badge } from "@/components/ui/badge";
import { CardLoadingFallback } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

import { D4HI3Module_AuditDifferences, NOT_IN_TEAM } from "../audits/audit-differences";

import {
    D4HI3Module_AuditCampaign_D4HGate,
    D4HI3Module_AuditCampaign_NoD4HAlert,
} from "./campaign-d4h-gate";

/**
 * An audit campaign's differences from D4H: per submitted member, where their answer disagrees
 * with what D4H has issued to them now, and what applying each fix would do. The differences are
 * read live from D4H with the caller's token, so they load behind their own boundary under the
 * header; with no token, the no-D4H alert takes their place.
 */
export function D4HI3Module_AuditCampaignDifferences({
    campaignId,
}: {
    campaignId: I3AuditCampaignId;
}) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    // `applyFixes` writes D4H equipment and queues D4H tasks, so it needs those permissions too.
    const mayApply = useHasPermission({
        i3Audit: ["update"],
        d4hEquipment: ["update"],
        d4hTask: ["apply"],
    });

    const { data: campaign } = useSuspenseQuery(
        trpc.i3AuditCampaigns.getCampaign.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Audit Campaigns",
                        href: scopedRoute(
                            {
                                organization: "/orgs/[slug]/d4h-i3/audit-campaigns",
                                team: "/teams/[slug]/d4h-i3/audit-campaigns",
                            },
                            {},
                        ),
                    },
                    {
                        label: campaign.name,
                        href: scopedRoute(
                            {
                                organization: "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]",
                                team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]",
                            },
                            { campaign_id: campaign.id },
                        ),
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title>Differences from D4H</Saratoga.Title>
            </Saratoga.Header>
            <D4HI3Module_AuditCampaign_D4HGate fallback={<D4HI3Module_AuditCampaign_NoD4HAlert />}>
                <Suspense fallback={<CardLoadingFallback />}>
                    <DifferencesBody
                        campaignId={campaignId}
                        canApply={campaign.status === "Active" && mayApply}
                    />
                </Suspense>
            </D4HI3Module_AuditCampaign_D4HGate>
        </Saratoga.Root>
    );
}

/**
 * The members' cards, those with differences first, then the ones matching D4H. On a campaign that
 * isn't Active, or for a viewer without `applyFixes`'s permissions (`canApply` false), the
 * differences are shown read-only.
 */
function DifferencesBody({
    campaignId,
    canApply,
}: {
    campaignId: I3AuditCampaignId;
    canApply: boolean;
}) {
    const organization = useOrganization();

    const { data } = useSuspenseQuery(
        trpc.i3Audits.listCampaignDifferences.queryOptions({
            organizationId: organization.id,
            campaignId,
        }),
    );

    const withDifferences = data.members.filter((member) => member.differences.length > 0);
    const matching = data.members.filter((member) => member.differences.length === 0);

    return (
        <>
            <D4HI3Module_AuditDifferences differences={data} canApply={canApply} linkMembers />

            {data.members.length === 0 ? (
                <Empty>
                    <EmptyDescription>
                        No members have submitted their answers yet.
                    </EmptyDescription>
                </Empty>
            ) : (
                <>
                    {withDifferences.length === 0 && (
                        <Empty>
                            <EmptyDescription>Every submitted answer matches D4H.</EmptyDescription>
                        </Empty>
                    )}
                    {matching.length > 0 && (
                        <Collapsible>
                            <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 border-b pb-1 font-semibold hover:text-accent-foreground">
                                <span>Match D4H</span>
                                <span className="flex items-center gap-2 text-sm font-normal text-muted-foreground">
                                    {matching.length} {matching.length === 1 ? "member" : "members"}
                                    <ChevronDownIcon className="size-4 group-data-[state=open]:rotate-180" />
                                </span>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                                <ul className="flex flex-col gap-1 pt-3 text-sm">
                                    {matching.map((member) => (
                                        <li
                                            key={member.auditId}
                                            className="flex flex-wrap items-center gap-2"
                                        >
                                            <I3AuditLink
                                                audit={{
                                                    id: member.auditId,
                                                    memberName: member.memberName,
                                                }}
                                            />
                                            {!member.inTeam && (
                                                <Badge variant="warning-outline">
                                                    {NOT_IN_TEAM}
                                                </Badge>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            </CollapsibleContent>
                        </Collapsible>
                    )}
                </>
            )}
        </>
    );
}
