/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { QueryClient } from "@tanstack/react-query";

import type { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { trpc, type RouterInput } from "@/trpc/client";
import { createEffects, invalidate, write } from "@/trpc/mutation-effector";

/**
 * The list's counts, the campaign's members, and who's left to add, after a member change. Who's
 * left to add is a D4H read, so it's only marked stale: the add dialog closes on success, and its
 * picker reads afresh when next opened, rather than D4H being read again as it closes.
 */
function campaignChanged(organizationId: string, campaignId: I3AuditCampaignId) {
    return [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
        invalidate(
            trpc.i3AuditCampaigns.listAddableMembers.queryFilter({ organizationId, campaignId }),
            { refetch: false },
        ),
    ];
}

/**
 * A member was withdrawn, or perhaps re-added: whether an officer can fill in their form changes,
 * whether their audit's fixes can be applied, and whether the campaign's differences include them.
 */
function memberAuditsChanged(organizationId: string, campaignId: I3AuditCampaignId) {
    return [
        invalidate(trpc.i3AuditCampaigns.getRequestForm.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.getAudit.queryFilter({ organizationId })),
        invalidate(
            trpc.i3Audits.listCampaignDifferences.queryFilter({ organizationId, campaignId }),
        ),
    ];
}

/** The campaign's status changed: its forms and audits carry it, and their fixes follow it. */
function campaignAuditsChanged(organizationId: string) {
    return [
        invalidate(trpc.i3AuditCampaigns.getRequestForm.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.getAudit.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.listAudits.queryFilter({ organizationId })),
    ];
}

/**
 * An officer took or saved a member's form. Only the campaign page's member dialog reads its
 * answers, and it isn't open then: they're marked stale, and read afresh when it next opens.
 */
function requestAnswersChanged(organizationId: string, requestId: string) {
    return invalidate(
        trpc.i3AuditCampaigns.getRequestAnswers.queryFilter({ organizationId, requestId }),
        { refetch: false },
    );
}

/**
 * Cache effects for `i3AuditCampaigns` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 */
export const i3AuditCampaignsEffects = createEffects<"i3AuditCampaigns">()({
    addMembers: ({ organizationId }, { campaignId }) => [
        ...campaignChanged(organizationId, campaignId),
        ...memberAuditsChanged(organizationId, campaignId),
    ],
    // Leaves the default (Active) list; the page shows its new status.
    archiveCampaign: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
        ...campaignAuditsChanged(organizationId),
    ],
    // The returned form is all of `getRequestForm`. The member's status changes, and who's changing
    // their audit.
    claimRequest: ({ organizationId, requestId }, form) => [
        write(trpc.i3AuditCampaigns.getRequestForm.queryKey({ organizationId, requestId }), form),
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(
            trpc.i3AuditCampaigns.getCampaign.queryFilter({
                organizationId,
                campaignId: form.campaign.id,
            }),
        ),
        requestAnswersChanged(organizationId, requestId),
        invalidate(trpc.i3Audits.getAudit.queryFilter({ organizationId })),
    ],
    // The new campaign joins the list. Its page isn't cached yet, but any entry for it is refetched.
    createCampaign: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
    ],
    // Gone from the list, and into the Rubbish bin; its page navigates away (`meta.navigates`). One
    // with audits can't be deleted.
    deleteCampaign: ({ organizationId }, { campaignId }) => [
        ...campaignChanged(organizationId, campaignId),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId })),
    ],
    // Gone from the list; its page navigates away (`meta.navigates`).
    discardCampaign: ({ organizationId }, { campaignId }) =>
        campaignChanged(organizationId, campaignId),
    removeRequest: ({ organizationId }, { campaignId }) =>
        campaignChanged(organizationId, campaignId),
    // The request's delivery changes, and with it the campaign's counts.
    // Whether a member can still change their answers depends on their link.
    resendRequest: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
        invalidate(trpc.i3AuditCampaigns.getRequestForm.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.getAudit.pathFilter()),
    ],
    restoreCampaign: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
        ...campaignAuditsChanged(organizationId),
    ],
    // The form itself is written as the save is sent (`saveRequestFormMutation`).
    saveRequestForm: ({ organizationId, requestId }) => [
        requestAnswersChanged(organizationId, requestId),
    ],
    // The campaign is no longer a Draft, and every member's delivery changes.
    sendCampaign: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
    ],
    // A new audit, or new answers to one: everything that reads the campaign's answers. The form is
    // written too: its page navigates away (`meta.navigates`), and a return mustn't find the Draft.
    submitRequestForm: ({ organizationId, requestId }, { auditId, campaignId }) => [
        write(
            trpc.i3AuditCampaigns.getRequestForm.queryKey({ organizationId, requestId }),
            (old) =>
                old && {
                    ...old,
                    formStatus: "Submitted",
                    audit: { id: auditId, auditor: "Officer" as const },
                },
        ),
        invalidate(trpc.i3AuditCampaigns.getRequestForm.queryFilter({ organizationId, requestId })),
        invalidate(
            trpc.i3AuditCampaigns.getRequestAnswers.queryFilter({ organizationId, requestId }),
        ),
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
        invalidate(
            trpc.i3AuditCampaigns.getNeedsReport.queryFilter({ organizationId, campaignId }),
        ),
        invalidate(trpc.i3Audits.getAudit.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.listAudits.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.listAuditDifferences.queryFilter({ organizationId })),
        invalidate(
            trpc.i3Audits.listCampaignDifferences.queryFilter({ organizationId, campaignId }),
        ),
    ],
    // The member's link dies and they become re-addable.
    withdrawRequest: ({ organizationId }, { campaignId }) => [
        ...campaignChanged(organizationId, campaignId),
        ...memberAuditsChanged(organizationId, campaignId),
    ],
});

/**
 * After a save or submit was refused: read the form as it is now, even if the officer has left its
 * page. Resolves once it's in the cache.
 */
export function refetchRequestForm(
    client: QueryClient,
    { organizationId, requestId }: RouterInput["i3AuditCampaigns"]["getRequestForm"],
) {
    return client.invalidateQueries({
        ...trpc.i3AuditCampaigns.getRequestForm.queryFilter({ organizationId, requestId }),
        refetchType: "all",
    });
}

/**
 * Saves the answers of a form the officer holds. They go into the cached form as the save is sent,
 * not once it succeeds, so leaving the form and coming back never seeds it from older answers. A
 * save that fails leaves them there, as the officer's latest; one that's refused (the form is no
 * longer theirs, or is out of date) refetches the form. Then the caller's `onError` runs.
 */
export function saveRequestFormMutation({
    onError,
}: Pick<
    NonNullable<Parameters<typeof trpc.i3AuditCampaigns.saveRequestForm.mutationOptions>[0]>,
    "onError"
> = {}) {
    return trpc.i3AuditCampaigns.saveRequestForm.mutationOptions({
        meta: { effects: i3AuditCampaignsEffects.saveRequestForm },
        async onMutate({ organizationId, requestId, formData, version }, { client }) {
            const queryKey = trpc.i3AuditCampaigns.getRequestForm.queryKey({
                organizationId,
                requestId,
            });
            // So a refetch already on its way doesn't overwrite these answers with older ones.
            await client.cancelQueries({ queryKey });
            client.setQueryData(queryKey, (old) => old && { ...old, answers: formData, version });
        },
        // The same answers, with the version the server gave them.
        onSuccess(version, { organizationId, requestId, formData }, _result, { client }) {
            const queryKey = trpc.i3AuditCampaigns.getRequestForm.queryKey({
                organizationId,
                requestId,
            });
            client.setQueryData(queryKey, (old) => old && { ...old, answers: formData, version });
        },
        async onError(error, variables, result, context) {
            if (error.data?.code === "CONFLICT" || error.data?.code === "NOT_FOUND") {
                await refetchRequestForm(context.client, variables);
            }
            return onError?.(error, variables, result, context);
        },
    });
}
