/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { ForbiddenError } from "@/lib/errors";
import { I3AuditApplyResult, I3AuditDifferences } from "@/lib/i3-audit-differences";
import { I3AuditNeedsReport } from "@/lib/i3-audit-needs";
import {
    I3_AUDIT_CAMPAIGN_NAME_MAX,
    I3_AUDIT_RECIPIENTS_MAX,
    I3AuditCampaignId,
    I3AuditDeliveryStatus,
    I3AuditHeldItem,
    I3AuditRequestId,
    I3AuditRequestStatus,
    I3AuditResponseData,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId, I3BundleSummary } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { recordStatusSchema } from "@/lib/validation";
import { getConfiguredD4HAccessToken } from "@/server/d4h-access-token";
import * as I3AuditCampaigns from "@/server/services/i3-audit-campaigns";
import * as I3Audits from "@/server/services/i3-audits";

import { createTrpcRouter, organizationProcedure } from "../init";

/**
 * Every I3 audit procedure is for system admins only (decision 15 of
 * `docs/plans/2026-11-25-kit-check-send.md`, kept by decision 8 of the campaigns plan): an org
 * member without the Better Auth `admin` role is refused, whatever their org roles.
 */
const i3AuditProcedure = organizationProcedure({}, { allowSystemAdmin: true }).use(
    ({ ctx, next }) => {
        if (!ctx.isSystemAdmin)
            throw new ForbiddenError("Audit campaigns are for system admins only.");
        return next();
    },
);

const I3AuditCampaignSummary = z.object({
    id: I3AuditCampaignId.schema,
    name: z.string(),
    team: z.object({ id: TeamId.schema, name: z.string() }),
    d4hTeamName: z.string(),
    bundleName: z.string(),
    sentAt: z.date().nullable(),
    status: recordStatusSchema,
    sentByName: z.string().nullable(),
    createdAt: z.date(),
    updatedAt: z.date(),
    counts: z.record(I3AuditRequestStatus, z.number()),
});

/** A request as the admin pages see it. Deliberately has no token hash. */
const I3AuditRequestSummary = z.object({
    id: I3AuditRequestId.schema,
    d4hMemberId: z.number(),
    memberName: z.string(),
    email: z.string().nullable(),
    deliveryStatus: I3AuditDeliveryStatus,
    sentAt: z.date().nullable(),
    openedAt: z.date().nullable(),
    submittedAt: z.date().nullable(),
    expiresAt: z.date().nullable(),
    withdrawnAt: z.date().nullable(),
    formStatus: z.string(),
    status: I3AuditRequestStatus,
});

const I3AuditSendResult = z.object({
    campaignId: I3AuditCampaignId.schema,
    sent: z.number(),
    failed: z.number(),
    noEmail: z.number(),
    inactive: z.number(),
});

/** A campaign a member change was made to. */
const I3AuditCampaignRef = z.object({ campaignId: I3AuditCampaignId.schema });

export const i3AuditCampaignsRouter = createTrpcRouter({
    /**
     * Add members of the campaign's D4H team, or re-add withdrawn ones. On a Draft they wait for
     * the send; on a sent campaign they're emailed at once. Returns how many were added, sent,
     * failed, had no email, or weren't sent because the campaign was archived or deleted
     * meanwhile.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     * @throws TRPCError(BAD_REQUEST) if no member is given, one is already in the campaign, one
     * isn't in its D4H team, or it would have too many members.
     * @throws TRPCError(CONFLICT) if the campaign was sent meanwhile.
     */
    addMembers: i3AuditProcedure
        .input(
            z.object({
                campaignId: I3AuditCampaignId.schema,
                d4hMemberIds: z.array(z.number().int()).min(1).max(I3_AUDIT_RECIPIENTS_MAX),
            }),
        )
        .output(
            z.object({
                campaignId: I3AuditCampaignId.schema,
                added: z.number(),
                sent: z.number(),
                failed: z.number(),
                noEmail: z.number(),
                inactive: z.number(),
            }),
        )
        .mutation(async ({ ctx, input: { campaignId, d4hMemberIds } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.addMembers(ctx, { accessToken, campaignId, d4hMemberIds });
        }),

    /**
     * Apply a member's selected differences from D4H, by key: each is recomputed live and acted
     * on only if it's still there and selectable (marked LOST or created in D4H, or a D4H task
     * queued); the rest are skipped. One failing doesn't stop the others.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization, or the token doesn't
     * reach the campaign's D4H team.
     * @throws TRPCError(BAD_REQUEST) if the member is withdrawn or hasn't submitted.
     */
    applyFixes: i3AuditProcedure
        .input(
            z.object({
                requestId: I3AuditRequestId.schema,
                // A member has at most a few differences per template; the cap only bounds a
                // hand-made request.
                keys: z.array(z.string().max(1000)).min(1).max(300),
            }),
        )
        .output(I3AuditApplyResult)
        .mutation(async ({ ctx, input: { requestId, keys } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3Audits.applyFixes(ctx, { accessToken, requestId, keys });
        }),

    /**
     * Archive a sent, Active campaign: it turns read-only and its links stop working; restore
     * brings it back.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it's a Draft or isn't Active.
     * @throws TRPCError(CONFLICT) if its status changed meanwhile.
     */
    archiveCampaign: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.archiveCampaign(ctx, campaignId);
        }),

    /**
     * Create a Draft audit campaign of the bundle, pinned to the team, with the bundle's
     * templates for the team's D4H team snapshotted and no members yet. Without a name, it's named
     * after the bundle and the month.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the team or the bundle isn't in the organization, or the
     * token doesn't reach the team's D4H team.
     * @throws TRPCError(BAD_REQUEST) if the team isn't Active or has no D4H link, or the bundle is
     * Deleted.
     */
    createCampaign: i3AuditProcedure
        .input(
            z.object({
                teamId: TeamId.schema,
                bundleId: I3BundleId.schema,
                name: z.string().trim().max(I3_AUDIT_CAMPAIGN_NAME_MAX).optional(),
            }),
        )
        .output(z.object({ campaignId: I3AuditCampaignId.schema }))
        .mutation(async ({ ctx, input: { teamId, bundleId, name } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.createCampaign(ctx, { accessToken, teamId, bundleId, name });
        }),

    /**
     * Delete a sent campaign (Active or Archived) to the Rubbish bin; its links stop working.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it's a Draft or already Deleted.
     * @throws TRPCError(CONFLICT) if its status changed meanwhile.
     */
    deleteCampaign: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.deleteCampaign(ctx, campaignId);
        }),

    /**
     * Discard a Draft: delete it with its members and their forms.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it has been sent.
     * @throws TRPCError(CONFLICT) if it was sent meanwhile.
     */
    discardCampaign: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.discardCampaign(ctx, campaignId);
        }),

    /**
     * An audit campaign with every member's request: delivery, status and times.
     *
     * @throws TRPCError(NOT_FOUND) if the audit campaign isn't in the organization.
     */
    getCampaign: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignSummary.extend({ requests: z.array(I3AuditRequestSummary) }))
        .query(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.requireCampaignById(ctx, campaignId);
        }),

    /**
     * What the campaign's members need, from their submitted (and not withdrawn) answers: grouped
     * by template, variant and size, and the needs not on the list. Reads only AVUT.
     *
     * @throws TRPCError(NOT_FOUND) if the audit campaign isn't in the organization.
     */
    getNeedsReport: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditNeedsReport)
        .query(async ({ ctx, input: { campaignId } }) => {
            return I3Audits.getNeedsReport(ctx, campaignId);
        }),

    /**
     * The needs report as one CSV file, a row per need, for the needs report's download route.
     * Reads only AVUT.
     *
     * @throws TRPCError(NOT_FOUND) if the audit campaign isn't in the organization.
     */
    getNeedsReportCsv: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(z.string())
        .query(async ({ ctx, input: { campaignId } }) => {
            return I3Audits.getNeedsReportCsv(ctx, campaignId);
        }),

    /**
     * What one member was asked (the campaign's templates and their held items, as snapshotted)
     * and their answers: the last submitted one and the working copy.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     */
    getRequestAnswers: i3AuditProcedure
        .input(z.object({ requestId: I3AuditRequestId.schema }))
        .output(
            z.object({
                templates: z.array(I3AuditTemplate),
                heldItems: z.array(I3AuditHeldItem),
                submittedData: I3AuditResponseData.nullable(),
                formData: I3AuditResponseData,
                formStatus: z.string(),
            }),
        )
        .query(async ({ ctx, input: { requestId } }) => {
            return I3AuditCampaigns.getRequestAnswers(ctx, requestId);
        }),

    /**
     * The members of the campaign's D4H team who can be added: those not in it, and withdrawn
     * ones (with the request re-adding them would reinstate).
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     */
    listAddableMembers: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(
            z.array(
                z.object({
                    d4hMemberId: z.number(),
                    name: z.string(),
                    email: z.string().nullable(),
                    withdrawnRequestId: I3AuditRequestId.schema.nullable(),
                }),
            ),
        )
        .query(async ({ ctx, input: { campaignId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.listAddableMembers(ctx, { accessToken, campaignId });
        }),

    /**
     * The organization's Active I3 bundles, to pick one to send.
     */
    listBundles: i3AuditProcedure.output(z.array(I3BundleSummary.schema)).query(async ({ ctx }) => {
        return I3AuditCampaigns.listBundles(ctx);
    }),

    /**
     * The organization's audit campaigns, newest first, with counts by status.
     */
    listCampaigns: i3AuditProcedure
        .output(z.array(I3AuditCampaignSummary))
        .query(async ({ ctx }) => {
            return I3AuditCampaigns.listCampaigns(ctx);
        }),

    /**
     * The campaign's differences from D4H, read live, per submitted (and not withdrawn) member:
     * each with its fix and whether it can be applied, and the token's D4H Equipment UPDATE and
     * CREATE on the campaign's D4H team.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     */
    listDifferences: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditDifferences)
        .query(async ({ ctx, input: { campaignId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3Audits.listDifferences(ctx, { accessToken, campaignId });
        }),

    /**
     * The organization's Active teams linked to a D4H team the caller's personal D4H token
     * reaches, to pin a campaign to.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     */
    listTeams: i3AuditProcedure
        .output(
            z.array(
                z.object({
                    id: TeamId.schema,
                    name: z.string(),
                    d4hTeamId: z.number(),
                    d4hTeamName: z.string(),
                }),
            ),
        )
        .query(async ({ ctx }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.listTeams(ctx, accessToken);
        }),

    /**
     * Remove a member from a Draft, deleting their request and form.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if the campaign has been sent (withdraw instead).
     * @throws TRPCError(CONFLICT) if it was sent meanwhile.
     */
    removeRequest: i3AuditProcedure
        .input(z.object({ requestId: I3AuditRequestId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { requestId } }) => {
            return I3AuditCampaigns.removeRequest(ctx, requestId);
        }),

    /**
     * Email a member their link again, with a new token and a fresh expiry; the old link stops
     * working. Their draft, submitted answers and progress are kept. Allowed for a sent member
     * with an email, a stuck Pending included.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if the member has no email, isn't sent yet, or is withdrawn.
     */
    resendRequest: i3AuditProcedure
        .input(z.object({ requestId: I3AuditRequestId.schema }))
        .output(
            z.object({
                campaignId: I3AuditCampaignId.schema,
                deliveryStatus: z.enum(["Sent", "Failed"]),
            }),
        )
        .mutation(async ({ ctx, input: { requestId } }) => {
            return I3AuditCampaigns.resendRequest(ctx, requestId);
        }),

    /**
     * Restore an Archived campaign to Active.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it isn't Archived.
     * @throws TRPCError(CONFLICT) if its status changed meanwhile.
     */
    restoreCampaign: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.restoreCampaign(ctx, campaignId);
        }),

    /**
     * Send a Draft audit campaign: refresh each member's name and email from D4H (those
     * added with no email too), mark the campaign sent, then email each of them their own link,
     * one at a time. Returns how many were sent, failed, had no email,
     * or weren't sent because the campaign was archived or deleted meanwhile.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     * @throws TRPCError(CONFLICT) if the campaign has already been sent.
     * @throws TRPCError(BAD_REQUEST) if it has no members, or D4H has an email for none of them.
     */
    sendCampaign: i3AuditProcedure
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditSendResult)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.sendCampaign(ctx, { accessToken, campaignId });
        }),

    /**
     * Withdraw a member from a sent campaign: their link stops working at once; their request and
     * answers are kept, shown as Withdrawn.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if the campaign is a Draft (remove instead), or the member is
     * already withdrawn.
     */
    withdrawRequest: i3AuditProcedure
        .input(z.object({ requestId: I3AuditRequestId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { requestId } }) => {
            return I3AuditCampaigns.withdrawRequest(ctx, requestId);
        }),
});
