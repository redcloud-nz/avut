/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useMutation, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";

import { showChangedElsewhere, workingCopyQuery } from "@/client/i3-audit-answers";
import { i3AuditCampaignsEffects, refetchRequestForm } from "@/client/i3-audit-campaigns-effects";
import { Saratoga } from "@/components/blocks/saratoga";
import { MutationButton } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { useVisitKey } from "@/hooks/use-visit-key";
import type { I3AuditRequestId } from "@/lib/schemas/i3-audit";
import { trpc, type RouterInput, type RouterOutput } from "@/trpc/client";

import { D4HI3Module_OfficerAudit_Form } from "../audits/officer-audit-form";

type RequestForm = RouterOutput["i3AuditCampaigns"]["getRequestForm"];

/**
 * A campaign member's audit, as an equipment officer fills it in: the form while the officer holds
 * it, otherwise a card that says what taking it does, or why they can't.
 */
export function D4HI3Module_AuditCampaign_RequestAudit_Content({
    requestId,
}: {
    requestId: I3AuditRequestId;
}) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const visit = useVisitKey();

    const { data: form } = useSuspenseQuery({
        ...trpc.i3AuditCampaigns.getRequestForm.queryOptions({
            organizationId: organization.id,
            requestId,
        }),
        // Kept while the page isn't showing: Back could otherwise restore a first load from before the
        // officer took the form, and taking it again would drop their unsaved answers.
        gcTime: Infinity,
        // The officer may have changed it on another device, Back can restore the page's first load,
        // and a reload can read the form before the save sent on leaving lands.
        refetchOnMount: "always",
        refetchOnWindowFocus: "always",
    });

    return (
        <Saratoga.Root className="max-w-2xl">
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
                        label: form.campaign.name,
                        href: scopedRoute(
                            {
                                organization: "/orgs/[slug]/d4h-i3/audit-campaigns/[campaign_id]",
                                team: "/teams/[slug]/d4h-i3/audit-campaigns/[campaign_id]",
                            },
                            { campaign_id: form.campaign.id },
                        ),
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title>{form.memberName}</Saratoga.Title>
            </Saratoga.Header>
            <RequestAudit key={visit} requestId={requestId} form={form} />
        </Saratoga.Root>
    );
}

/** The form or a card. Keyed on the visit, so a return starts with fresh mutations too. */
function RequestAudit({ requestId, form }: { requestId: I3AuditRequestId; form: RequestForm }) {
    const logger = useLogger("D4HI3Module", "AuditCampaign_RequestAudit");
    const organization = useOrganization();
    const router = useRouter();
    const scopedRoute = useScopedRoute();
    const user = useCurrentUser();
    const workingCopy = workingCopyQuery(user?.id, requestId);

    const holdsDraft = (latest: RequestForm) =>
        !closedReason(latest) &&
        latest.formStatus === "Draft" &&
        !!user &&
        latest.officer?.id === user.id;

    /**
     * After a save or submit was refused: show the latest answers, or the card that says who has the
     * form now.
     *
     * @returns whether the officer still has it, and it was changed somewhere else.
     */
    async function handleRefused(
        client: QueryClient,
        variables: RouterInput["i3AuditCampaigns"]["saveRequestForm"],
    ): Promise<boolean> {
        const latest = await refetchRequestForm(client, variables);
        if (!latest) return false;
        if (!holdsDraft(latest)) {
            client.setQueryData(workingCopy.queryKey, null);
            return false;
        }
        return showChangedElsewhere(client, workingCopy, variables.version, latest.version);
    }

    const save = useMutation(
        trpc.i3AuditCampaigns.saveRequestForm.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.saveRequestForm },
            async onError(error, variables, _result, { client }) {
                if (error.data?.code === "CONFLICT" || error.data?.code === "NOT_FOUND") {
                    await handleRefused(client, variables);
                    logger.warn("Audit save refused", error.message);
                    return;
                }
                logger.error("Failed to save the audit", error.message);
            },
        }),
    );

    const submit = useMutation(
        trpc.i3AuditCampaigns.submitRequestForm.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.submitRequestForm, navigates: true },
            async onError(error, variables, _result, { client }) {
                if (error.data?.code === "CONFLICT" && (await handleRefused(client, variables))) {
                    return;
                }
                logger.error("Failed to submit the audit", error.message);
                toast.error(`Failed to submit the audit: ${error.message}`);
            },
        }),
    );
    const submitting = submit.isPending || submit.isSuccess;

    const closed = closedReason(form);
    // Submitted, the form stays up until the audit's page opens, though it's no longer a Draft.
    if (!holdsDraft(form) && !submitting) {
        if (!closed) return <ClaimRequest_Card requestId={requestId} form={form} />;
        return (
            <Card>
                <CardHeader>
                    <CardTitle>{closed.title}</CardTitle>
                    <CardDescription>{closed.description}</CardDescription>
                </CardHeader>
            </Card>
        );
    }

    return (
        <D4HI3Module_OfficerAudit_Form
            formId={requestId}
            subject={{
                memberName: form.memberName,
                teamName: form.campaign.d4hTeamName,
                bundleName: form.bundleName,
            }}
            templates={form.templates}
            heldItems={form.heldItems}
            answers={form.answers}
            version={form.version}
            save={(formData, version) =>
                save.mutateAsync({ organizationId: organization.id, requestId, formData, version })
            }
            saveStatus={save.status}
            resetSave={save.reset}
            submit={(formData, version) =>
                submit.mutateAsync(
                    { organizationId: organization.id, requestId, formData, version },
                    {
                        // Here, not on the mutation: an officer who has left isn't pulled back.
                        onSuccess({ auditId }) {
                            router.push(
                                scopedRoute(
                                    {
                                        organization: "/orgs/[slug]/d4h-i3/audits/[audit_id]",
                                        team: "/teams/[slug]/d4h-i3/audits/[audit_id]",
                                    },
                                    { audit_id: auditId },
                                ),
                            );
                        },
                    },
                )
            }
            submitting={submitting}
        />
    );
}

/** Why no officer can take the form (`claimRequest` would refuse), or null if one can. */
function closedReason({
    campaign,
    memberName,
    withdrawnAt,
    audit,
}: RequestForm): { title: string; description: string } | null {
    if (campaign.status !== "Active") {
        return {
            title: `This campaign is ${campaign.status.toLowerCase()}`,
            description: "Its audits can't be changed.",
        };
    }
    if (campaign.sentAt === null) {
        return {
            title: "This campaign hasn't been sent yet",
            description: "Its audits can be filled in once it has.",
        };
    }
    if (withdrawnAt) {
        return {
            title: `${memberName} has been withdrawn`,
            description: "Add them to the campaign again to do their audit.",
        };
    }
    if (audit?.auditor === "Member") {
        return {
            title: `${memberName} has submitted their own audit`,
            description: "It can't be taken over.",
        };
    }
    return null;
}

/** Takes the form for the officer, after saying what that does to whoever else has it. */
function ClaimRequest_Card({
    requestId,
    form: { memberName, officer, formStatus, hasLiveLink, audit },
}: {
    requestId: I3AuditRequestId;
    form: RequestForm;
}) {
    const logger = useLogger("D4HI3Module", "ClaimRequest_Card");
    const organization = useOrganization();

    const claim = useMutation(
        trpc.i3AuditCampaigns.claimRequest.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.claimRequest },
            onError(error, { organizationId }, _result, { client }) {
                logger.error("Failed to take the audit", error.message);
                toast.error(`Failed to open the audit: ${error.message}`);
                // Refused because something changed since the page was read: show what.
                void client.invalidateQueries(
                    trpc.i3AuditCampaigns.getRequestForm.queryFilter({ organizationId, requestId }),
                );
            },
        }),
    );

    // Always another officer: the caller's own Draft shows the form.
    const holder = formStatus === "Draft" ? officer : null;

    return (
        <Card>
            <CardHeader>
                <CardTitle>
                    {holder
                        ? `${holder.name} is filling this in`
                        : audit
                          ? "This audit has been submitted"
                          : `Fill in ${memberName}'s audit`}
                </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
                {holder && (
                    <p>
                        If you take over, {holder.name} can&apos;t save or submit it any more. The
                        answers so far are kept.
                    </p>
                )}
                {hasLiveLink && (
                    <p>
                        The link emailed to {memberName} will stop working. Any answers they&apos;ve
                        given are kept.
                    </p>
                )}
                {audit && <p>The submitted answers will be changed when you submit again.</p>}
                {!holder && !hasLiveLink && !audit && <p>You answer for them, in the app.</p>}
            </CardContent>
            <CardFooter>
                <MutationButton
                    status={claim.status}
                    onClick={() =>
                        claim.mutate({
                            organizationId: organization.id,
                            requestId,
                            holderId: holder?.id ?? null,
                        })
                    }
                    text={{
                        idle: holder ? "Take over" : audit ? "Change answers" : "Start audit",
                        pending: "Opening",
                        success: "Opened",
                    }}
                />
            </CardFooter>
        </Card>
    );
}
