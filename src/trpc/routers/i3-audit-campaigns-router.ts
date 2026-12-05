/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { I3AuditNeedsReport } from "@/lib/i3-audit-needs";
import {
    I3_AUDIT_CAMPAIGN_NAME_MAX,
    I3_AUDIT_RECIPIENTS_MAX,
    I3AuditAnswersVersion,
    I3AuditCampaignId,
    I3AuditDeliveryStatus,
    I3AuditHeldItem,
    I3AuditId,
    I3Auditor,
    I3AuditRequestId,
    I3AuditRequestStatus,
    I3AuditResponseData,
    I3AuditSaveVersion,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId, I3BundleSummary } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { UserId, UserRef } from "@/lib/schemas/user";
import { recordStatusSchema } from "@/lib/validation";
import { getConfiguredD4HAccessToken } from "@/server/d4h-access-token";
import * as I3AuditCampaigns from "@/server/services/i3-audit-campaigns";
import * as I3Audits from "@/server/services/i3-audits";
import * as I3OfficerAudits from "@/server/services/i3-officer-audits";

import { createTrpcRouter, organizationProcedure } from "../init";

const I3AuditCampaignSummary = z.object({
    id: I3AuditCampaignId.schema,
    name: z.string(),
    team: z.object({ id: TeamId.schema, name: z.string() }),
    d4hTeamName: z.string(),
    bundleName: z.string().nullable(),
    auditor: I3Auditor,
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
    auditId: I3AuditId.schema.nullable(),
    auditedBy: I3Auditor.nullable(),
    submittedAt: z.date().nullable(),
    expiresAt: z.date().nullable(),
    withdrawnAt: z.date().nullable(),
    formStatus: z.string(),
    officer: UserRef.schema.nullable(),
    status: I3AuditRequestStatus,
});

/** A member's form as an officer sees it. Deliberately has no token hash. */
const I3AuditRequestForm = z.object({
    campaign: z.object({
        id: I3AuditCampaignId.schema,
        name: z.string(),
        status: recordStatusSchema,
        auditor: I3Auditor,
        sentAt: z.date().nullable(),
        teamId: TeamId.schema,
        d4hTeamName: z.string(),
    }),
    memberName: z.string(),
    withdrawnAt: z.date().nullable(),
    bundleName: z.string(),
    templates: z.array(I3AuditTemplate),
    heldItems: z.array(I3AuditHeldItem),
    answers: I3AuditResponseData,
    version: I3AuditAnswersVersion,
    formStatus: z.string(),
    officer: UserRef.schema.nullable(),
    hasLiveLink: z.boolean(),
    audit: z.object({ id: I3AuditId.schema, auditor: I3Auditor }).nullable(),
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
     * the send; on a sent campaign they're emailed at once, unless officers fill it in. Returns
     * how many were added, sent, failed, had no email, or weren't sent because the campaign was
     * archived or deleted meanwhile.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     * @throws TRPCError(BAD_REQUEST) if no member is given, one is already in the campaign, one
     * isn't in its D4H team, or it would have too many members.
     * @throws TRPCError(CONFLICT) if the campaign was sent meanwhile.
     */
    addMembers: organizationProcedure({ i3Audit: ["update", "send"] })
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
            const result = await I3AuditCampaigns.addMembers(ctx, {
                accessToken,
                campaignId,
                d4hMemberIds,
            });
            // Adding no longer emails anyone. Until task 4 of
            // `docs/plans/2026-12-05-i3-campaign-no-draft.md` narrows this output, the send
            // counts it still has are zero.
            return { ...result, sent: 0, failed: 0, inactive: 0 };
        }),

    /**
     * Archive a sent, Active campaign: it turns read-only and its links stop working; restore
     * brings it back.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it's a Draft or isn't Active.
     * @throws TRPCError(CONFLICT) if its status changed meanwhile.
     */
    archiveCampaign: organizationProcedure({ i3Audit: ["update"] })
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.archiveCampaign(ctx, campaignId);
        }),

    /**
     * Take a member's form to fill it in for them: it becomes the caller's Draft, with the answers
     * so far, and the member's emailed link stops working. Also how an officer reopens an audit an
     * officer submitted. `holderId` is the officer the caller was told has the form, or null.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if the campaign is a Draft or isn't Active, or the member is
     * withdrawn or has submitted their own audit.
     * @throws TRPCError(CONFLICT) if the campaign was archived or deleted meanwhile, or an officer
     * other than `holderId` has the form.
     */
    claimRequest: organizationProcedure({ i3Audit: ["update"] })
        .input(
            z.object({
                requestId: I3AuditRequestId.schema,
                holderId: UserId.schema.nullable(),
            }),
        )
        .output(I3AuditRequestForm)
        .mutation(async ({ ctx, input: { requestId, holderId } }) => {
            return I3OfficerAudits.claimRequest(ctx, requestId, holderId);
        }),

    /**
     * Create an audit campaign of the bundle, pinned to the team, with the bundle's templates for
     * the team's D4H team snapshotted and no members yet. Without a name, it's named after the
     * bundle and the month. One its members fill in (the default) is a Draft until it's sent; one
     * officers fill in is live at once.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the team or the bundle isn't in the organization, or the
     * token doesn't reach the team's D4H team.
     * @throws TRPCError(BAD_REQUEST) if the team isn't Active or has no D4H link, or the bundle is
     * Deleted.
     */
    createCampaign: organizationProcedure({ i3Audit: ["create"] })
        .input(
            z.object({
                teamId: TeamId.schema,
                bundleId: I3BundleId.schema,
                name: z.string().trim().max(I3_AUDIT_CAMPAIGN_NAME_MAX).optional(),
                auditor: I3Auditor.default("Member"),
            }),
        )
        .output(z.object({ campaignId: I3AuditCampaignId.schema }))
        .mutation(async ({ ctx, input: { teamId, bundleId, name, auditor } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.createCampaign(ctx, {
                accessToken,
                teamId,
                bundleId,
                name,
                auditor,
            });
        }),

    /**
     * Delete a sent campaign (Active or Archived) to the Rubbish bin; its links stop working.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it's a Draft, already Deleted, or has a submitted audit.
     * @throws TRPCError(CONFLICT) if its status changed meanwhile.
     */
    deleteCampaign: organizationProcedure({ i3Audit: ["delete"] })
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.deleteCampaign(ctx, campaignId);
        }),

    /**
     * Discard is gone (decision 6 of `docs/plans/2026-12-05-i3-campaign-no-draft.md`): until task 4
     * of that plan removes this procedure and its dialog, it deletes the campaign to the Rubbish
     * bin, as `deleteCampaign` does.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it's already Deleted, or has a submitted audit.
     * @throws TRPCError(CONFLICT) if its status changed meanwhile.
     */
    discardCampaign: organizationProcedure({ i3Audit: ["delete"] })
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.deleteCampaign(ctx, campaignId);
        }),

    /**
     * An audit campaign with every member's request: delivery, status and times.
     *
     * @throws TRPCError(NOT_FOUND) if the audit campaign isn't in the organization.
     */
    getCampaign: organizationProcedure({ i3Audit: ["view"] })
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
    getNeedsReport: organizationProcedure({ i3Audit: ["view"] })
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
    getNeedsReportCsv: organizationProcedure({ i3Audit: ["view"] })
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
    getRequestAnswers: organizationProcedure({ i3Audit: ["view"] })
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
     * A member's form, for an officer to fill in: what they're asked, the answers so far, and who
     * holds it.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     */
    getRequestForm: organizationProcedure({ i3Audit: ["update"] })
        .input(z.object({ requestId: I3AuditRequestId.schema }))
        .output(I3AuditRequestForm)
        .query(async ({ ctx, input: { requestId } }) => {
            return I3OfficerAudits.getRequestForm(ctx, requestId);
        }),

    /**
     * The members of the campaign's D4H team who can be added: those not in it, and withdrawn
     * ones (with the request re-adding them would reinstate).
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     */
    listAddableMembers: organizationProcedure({ i3Audit: ["view"] })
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
    listBundles: organizationProcedure({ i3Audit: ["view"] })
        .output(z.array(I3BundleSummary.schema))
        .query(async ({ ctx }) => {
            return I3AuditCampaigns.listBundles(ctx);
        }),

    /**
     * The organization's audit campaigns, newest first, with counts by status. With a `teamId`,
     * only that team's campaigns.
     */
    listCampaigns: organizationProcedure({ i3Audit: ["view"] })
        .input(z.object({ teamId: TeamId.schema.optional() }))
        .output(z.array(I3AuditCampaignSummary))
        .query(async ({ ctx, input: { teamId } }) => {
            return I3AuditCampaigns.listCampaigns(ctx, teamId);
        }),

    /**
     * The organization's Active teams linked to a D4H team the caller's personal D4H token
     * reaches, to pin a campaign to.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     */
    listTeams: organizationProcedure({ i3Audit: ["view"] })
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
    removeRequest: organizationProcedure({ i3Audit: ["update"] })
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
     * @throws TRPCError(BAD_REQUEST) if officers fill in the campaign, or the member has no email,
     * isn't sent yet, or is withdrawn.
     */
    resendRequest: organizationProcedure({ i3Audit: ["send"] })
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
    restoreCampaign: organizationProcedure({ i3Audit: ["update"] })
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            return I3AuditCampaigns.restoreCampaign(ctx, campaignId);
        }),

    /**
     * Save the answers of a form the caller holds.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(CONFLICT) if the form isn't a Draft the caller holds, the member is
     * withdrawn, the campaign isn't Active, or the form has changed since the version the answers
     * are based on.
     */
    saveRequestForm: organizationProcedure({ i3Audit: ["update"] })
        .input(
            z.object({
                requestId: I3AuditRequestId.schema,
                formData: I3AuditResponseData,
                version: I3AuditSaveVersion,
            }),
        )
        .output(I3AuditSaveVersion)
        .mutation(async ({ ctx, input: { requestId, formData, version } }) => {
            return I3OfficerAudits.saveRequestForm(ctx, { requestId, formData, version });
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
     * @throws TRPCError(BAD_REQUEST) if officers fill it in, it has no members, or D4H has an email
     * for none of them.
     */
    sendCampaign: organizationProcedure({ i3Audit: ["send"] })
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditSendResult)
        .mutation(async ({ ctx, input: { campaignId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3AuditCampaigns.sendCampaign(ctx, { accessToken, campaignId });
        }),

    /**
     * Submit a form the caller holds: its answers become the member's audit, recorded by the
     * caller, or update the one an officer submitted before.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(CONFLICT) if the form isn't a Draft the caller holds, the member is
     * withdrawn, the campaign isn't Active, or the form has changed since the version the answers
     * are based on.
     * @throws TRPCError(BAD_REQUEST) if something the form asks is unanswered, or a variant isn't
     * one the template offers.
     */
    submitRequestForm: organizationProcedure({ i3Audit: ["update"] })
        .input(
            z.object({
                requestId: I3AuditRequestId.schema,
                formData: I3AuditResponseData,
                version: I3AuditSaveVersion,
            }),
        )
        .output(z.object({ auditId: I3AuditId.schema, campaignId: I3AuditCampaignId.schema }))
        .mutation(async ({ ctx, input: { requestId, formData, version } }) => {
            return I3OfficerAudits.submitRequestForm(ctx, { requestId, formData, version });
        }),

    /**
     * Rename an Active campaign, Draft or live.
     *
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if it isn't Active.
     * @throws TRPCError(CONFLICT) if it was discarded, archived or deleted meanwhile.
     */
    updateCampaign: organizationProcedure({ i3Audit: ["update"] })
        .input(
            z.object({
                campaignId: I3AuditCampaignId.schema,
                update: z.object({
                    name: z.string().trim().min(1).max(I3_AUDIT_CAMPAIGN_NAME_MAX),
                }),
            }),
        )
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { campaignId, update } }) => {
            return I3AuditCampaigns.updateCampaign(ctx, campaignId, update);
        }),

    /**
     * Withdraw a member from a sent campaign: their link stops working at once; their request and
     * answers are kept, shown as Withdrawn.
     *
     * @throws TRPCError(NOT_FOUND) if the request isn't in the organization.
     * @throws TRPCError(BAD_REQUEST) if the campaign is a Draft (remove instead), or the member is
     * already withdrawn.
     */
    withdrawRequest: organizationProcedure({ i3Audit: ["update"] })
        .input(z.object({ requestId: I3AuditRequestId.schema }))
        .output(I3AuditCampaignRef)
        .mutation(async ({ ctx, input: { requestId } }) => {
            return I3AuditCampaigns.withdrawRequest(ctx, requestId);
        }),
});
