/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";
import { createEffects, invalidate } from "@/trpc/mutation-effector";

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
 * A member was withdrawn, or perhaps re-added: whether their audit's fixes can be applied changes,
 * and whether the campaign's differences include them.
 */
function memberAuditsChanged(organizationId: string, campaignId: I3AuditCampaignId) {
    return [
        invalidate(trpc.i3Audits.getAudit.queryFilter({ organizationId })),
        invalidate(
            trpc.i3Audits.listCampaignDifferences.queryFilter({ organizationId, campaignId }),
        ),
    ];
}

/** The campaign's status changed: its audits carry it, and their fixes follow it. */
function campaignAuditsChanged(organizationId: string) {
    return [
        invalidate(trpc.i3Audits.getAudit.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.listAudits.queryFilter({ organizationId })),
    ];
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
    // The new Draft joins the list. Its page isn't cached yet, but any entry for it is refetched.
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
        invalidate(trpc.i3Audits.getAudit.pathFilter()),
    ],
    restoreCampaign: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
        ...campaignAuditsChanged(organizationId),
    ],
    // The campaign is no longer a Draft, and every member's delivery changes.
    sendCampaign: ({ organizationId }, { campaignId }) => [
        invalidate(trpc.i3AuditCampaigns.listCampaigns.queryFilter({ organizationId })),
        invalidate(trpc.i3AuditCampaigns.getCampaign.queryFilter({ organizationId, campaignId })),
    ],
    // The member's link dies and they become re-addable.
    withdrawRequest: ({ organizationId }, { campaignId }) => [
        ...campaignChanged(organizationId, campaignId),
        ...memberAuditsChanged(organizationId, campaignId),
    ],
});
