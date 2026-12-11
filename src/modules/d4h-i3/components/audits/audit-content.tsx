/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { QueryErrorResetBoundary, useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { I3AuditCampaignLink } from "@/components/entity-links/i3-audit-campaign-link";
import { I3BundleLink } from "@/components/entity-links/i3-bundle-link";
import { TeamLink } from "@/components/entity-links/team-link";
import { I3Audit_Summary } from "@/components/i3-audit/i3-audit-summary";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardLoadingFallback } from "@/components/ui/card";
import {
    DataItem,
    DataItemDateValue,
    DataItemTitle,
    DataItemValue,
    DataList,
} from "@/components/ui/data-item";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { RecordCardEditButton } from "@/components/ui/record-card-actions";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type { I3AuditId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

import {
    D4HI3Module_AuditCampaign_D4HGate,
    D4HI3Module_AuditCampaign_NoD4HAlert,
} from "../audit-campaigns/campaign-d4h-gate";

import { D4HI3Module_AuditDifferences, NOT_IN_TEAM } from "./audit-differences";

/**
 * A submitted audit: its record, the member's answers as the equipment officer reads them, and how
 * they differ from D4H. The differences are read live with the caller's token, so they load behind
 * their own boundaries: without a token, or with D4H failing, the rest of the page still shows.
 */
export function D4HI3Module_Audit_Content({ auditId }: { auditId: I3AuditId }) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    // `applyFixes` writes D4H equipment and queues D4H tasks, so it needs those permissions too.
    const mayApply = useHasPermission({
        i3Audit: ["update"],
        d4hEquipment: ["update"],
        d4hTask: ["apply"],
    });
    const mayUpdate = useHasPermission({ i3Audit: ["update"] });
    // `TeamLink` leads to the org admin team page; without org view it renders plain text itself.
    const canViewTeam = useHasPermission({ team: ["view"] });

    const { data: audit } = useSuspenseQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );

    // An officer's audit can be claimed again while its campaign is Active and its member isn't
    // withdrawn, which is also when its fixes can be applied. A standalone one never changes.
    const changeHref =
        audit.auditor === "Officer" &&
        audit.campaign &&
        audit.requestId &&
        audit.canApply &&
        mayUpdate
            ? scopedRoute(
                  {
                      organization:
                          "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]",
                      team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]/members/[request_id]",
                  },
                  { campaign_id: audit.campaign.id, request_id: audit.requestId },
              )
            : null;

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Audits",
                        href: `${scopedRoute(
                            {
                                organization: "/orgs/[slug]/d4h-i3/audits",
                                team: "/teams/[slug]/d4h-i3/audits",
                            },
                            {},
                        )}?tab=submitted`,
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title>{audit.memberName}</Saratoga.Title>
            </Saratoga.Header>
            <RecordCard
                label="Audit"
                updatedAt={audit.updatedAt}
                action={
                    changeHref && (
                        <RecordCardEditButton
                            label="Change answers"
                            category="Audits"
                            primary
                            asChild
                        >
                            <Link href={changeHref} />
                        </RecordCardEditButton>
                    )
                }
            >
                <CardContent>
                    <DataList>
                        <RecordCardId label="ID" id={audit.id} />
                        <DataItem>
                            <DataItemTitle>Member</DataItemTitle>
                            <DataItemValue>{audit.memberName}</DataItemValue>
                        </DataItem>
                        <DataItem>
                            <DataItemTitle>Team</DataItemTitle>
                            <DataItemValue>
                                {canViewTeam ? <TeamLink team={audit.team} /> : audit.team.name}
                            </DataItemValue>
                        </DataItem>
                        <DataItem>
                            <DataItemTitle>Bundle</DataItemTitle>
                            <DataItemValue>
                                {audit.bundle ? <I3BundleLink bundle={audit.bundle} /> : "—"}
                            </DataItemValue>
                        </DataItem>
                        <DataItem>
                            <DataItemTitle>Campaign</DataItemTitle>
                            <DataItemValue>
                                {audit.campaign ? (
                                    <I3AuditCampaignLink campaign={audit.campaign} />
                                ) : (
                                    "—"
                                )}
                            </DataItemValue>
                        </DataItem>
                        <DataItem>
                            <DataItemTitle>Done by</DataItemTitle>
                            <DataItemValue>
                                {audit.auditor === "Member"
                                    ? "The member"
                                    : (audit.recordedByName ?? "An equipment officer")}
                            </DataItemValue>
                        </DataItem>
                        <DataItem inline>
                            <DataItemTitle>Submitted</DataItemTitle>
                            <DataItemDateValue date={audit.submittedAt} />
                        </DataItem>
                    </DataList>
                </CardContent>
            </RecordCard>
            {audit.editing && (
                <Alert variant="info">
                    <AlertTitle>Being changed</AlertTitle>
                    <AlertDescription>
                        {audit.editing.by === "Member"
                            ? `${audit.memberName} has reopened their answers to change them. These are the ones they last submitted.`
                            : `${audit.editing.officerName ?? "An officer"} has reopened the answers to change them. These are the ones last submitted.`}
                    </AlertDescription>
                </Alert>
            )}
            <section className="space-y-4 pt-4">
                <h2 className="text-lg font-semibold tracking-tight">Answers</h2>
                <I3Audit_Summary
                    templates={audit.templates}
                    heldItems={audit.heldItems}
                    response={audit.answers}
                    intro={false}
                />
            </section>
            <section className="space-y-4 pt-4">
                <h2 className="text-lg font-semibold tracking-tight">Differences from D4H</h2>
                <DifferencesBoundary>
                    <Differences auditId={auditId} canApply={audit.canApply && mayApply} />
                </DifferencesBoundary>
            </section>
        </Saratoga.Root>
    );
}

/**
 * The differences' loading and error states. With no token, the no-D4H alert; any other failure (a
 * token that doesn't reach the audit's team, a D4H outage) costs this section, not the page.
 */
function DifferencesBoundary({ children }: { children: ReactNode }) {
    return (
        <QueryErrorResetBoundary>
            {({ reset }) => (
                <ErrorBoundary
                    onReset={reset}
                    fallbackRender={({ error, resetErrorBoundary }) => (
                        <Alert variant="destructive">
                            <AlertTitle>Couldn&rsquo;t compare with D4H</AlertTitle>
                            <AlertDescription>
                                <p>
                                    {error instanceof Error
                                        ? error.message
                                        : "Something went wrong."}
                                </p>
                                <Button variant="outline" size="sm" onClick={resetErrorBoundary}>
                                    Try again
                                </Button>
                            </AlertDescription>
                        </Alert>
                    )}
                >
                    <D4HI3Module_AuditCampaign_D4HGate
                        fallback={<D4HI3Module_AuditCampaign_NoD4HAlert />}
                    >
                        <Suspense fallback={<CardLoadingFallback />}>{children}</Suspense>
                    </D4HI3Module_AuditCampaign_D4HGate>
                </ErrorBoundary>
            )}
        </QueryErrorResetBoundary>
    );
}

/** The audit's differences, read-only without `canApply`, or that the answers match D4H. */
function Differences({ auditId, canApply }: { auditId: I3AuditId; canApply: boolean }) {
    const organization = useOrganization();

    const { data } = useSuspenseQuery(
        trpc.i3Audits.listAuditDifferences.queryOptions(
            { organizationId: organization.id, auditId },
            {
                // Refetch when the page opens, so a resubmit's differences match the answers above.
                // Not a plain "always": the mount after suspending would read D4H a second time.
                refetchOnMount: (query) => (query.isStaleByTime(1000) ? "always" : false),
            },
        ),
    );

    // The audit's member is the only entry.
    const matching = data.members.find((member) => member.differences.length === 0);

    return (
        <>
            <D4HI3Module_AuditDifferences differences={data} canApply={canApply} />
            {matching && (
                <Empty>
                    <EmptyDescription>These answers match D4H.</EmptyDescription>
                    {!matching.inTeam && <Badge variant="warning-outline">{NOT_IN_TEAM}</Badge>}
                </Empty>
            )}
        </>
    );
}
