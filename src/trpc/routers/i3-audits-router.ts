/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { I3AuditApplyResult, I3AuditDifferences } from "@/lib/i3-audit-differences";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditAnswersVersion,
    I3AuditCampaignId,
    I3AuditHeldItem,
    I3AuditId,
    I3Auditor,
    I3AuditRequestId,
    I3AuditResponseData,
    I3AuditSaveVersion,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleId, I3BundleRef } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { recordStatusSchema } from "@/lib/validation";
import { getConfiguredD4HAccessToken } from "@/server/d4h-access-token";
import * as I3Audits from "@/server/services/i3-audits";
import * as I3OfficerAudits from "@/server/services/i3-officer-audits";

import { createTrpcRouter, organizationProcedure } from "../init";

const I3AuditSummary = z.object({
    id: I3AuditId.schema,
    memberName: z.string(),
    team: z.object({ id: TeamId.schema, name: z.string() }),
    bundle: I3BundleRef.schema.nullable(),
    campaign: z
        .object({ id: I3AuditCampaignId.schema, name: z.string(), status: recordStatusSchema })
        .nullable(),
    submittedAt: z.date(),
});

const I3AuditDraftSummary = z.object({
    id: FormInstanceId.schema,
    memberName: z.string(),
    team: z.object({ id: TeamId.schema, name: z.string() }),
    bundle: I3BundleRef.schema.nullable(),
    createdAt: z.date(),
});

export const i3AuditsRouter = createTrpcRouter({
    /**
     * Apply an audit's selected differences from D4H, by key: each is recomputed live and acted
     * on only if it's still there and selectable (marked LOST or created in D4H, or a D4H task
     * queued); the rest are skipped. One failing doesn't stop the others.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the audit isn't in the organization, or the token doesn't
     * reach its D4H team.
     * @throws TRPCError(BAD_REQUEST) if its campaign isn't Active, or its member is withdrawn.
     */
    applyFixes: organizationProcedure({
        i3Audit: ["update"],
        d4hEquipment: ["update"],
        d4hTask: ["apply"],
    })
        .input(
            z.object({
                auditId: I3AuditId.schema,
                // A member has at most a few differences per template; the cap only bounds a
                // hand-made request.
                keys: z.array(z.string().max(1000)).min(1).max(300),
            }),
        )
        .output(I3AuditApplyResult)
        .mutation(async ({ ctx, input: { auditId, keys } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3Audits.applyFixes(ctx, { accessToken, auditId, keys });
        }),

    /**
     * Delete one of the caller's standalone audit drafts.
     *
     * @throws TRPCError(NOT_FOUND) if it isn't a draft of the caller's in the organization.
     */
    discardDraft: organizationProcedure({ i3Audit: ["create"] })
        .input(z.object({ formInstanceId: FormInstanceId.schema }))
        .mutation(async ({ ctx, input: { formInstanceId } }) => {
            await I3OfficerAudits.discardDraft(ctx, formInstanceId);
        }),

    /**
     * An audit: what the member was asked (as snapshotted), the last submitted answers, its
     * campaign and request if it has them, whether its fixes can be applied, and who (the member
     * or an officer) is changing the answers.
     *
     * @throws TRPCError(NOT_FOUND) if the audit isn't in the organization.
     */
    getAudit: organizationProcedure({ i3Audit: ["view"] })
        .input(z.object({ auditId: I3AuditId.schema }))
        .output(
            I3AuditSummary.extend({
                d4hTeamName: z.string(),
                auditor: I3Auditor,
                recordedByName: z.string().nullable(),
                createdAt: z.date(),
                updatedAt: z.date(),
                templates: z.array(I3AuditTemplate),
                heldItems: z.array(I3AuditHeldItem),
                answers: I3AuditResponseData,
                canApply: z.boolean(),
                requestId: I3AuditRequestId.schema.nullable(),
                editing: z.object({ by: I3Auditor, officerName: z.string().nullable() }).nullable(),
            }),
        )
        .query(async ({ ctx, input: { auditId } }) => {
            return I3Audits.requireAuditById(ctx, auditId);
        }),

    /**
     * One of the caller's standalone audit drafts: what the member is asked, and the answers so far.
     *
     * @throws TRPCError(NOT_FOUND) if it isn't a draft of the caller's in the organization.
     */
    getDraft: organizationProcedure({ i3Audit: ["create"] })
        .input(z.object({ formInstanceId: FormInstanceId.schema }))
        .output(
            I3AuditDraftSummary.extend({
                d4hTeamName: z.string(),
                templates: z.array(I3AuditTemplate),
                heldItems: z.array(I3AuditHeldItem),
                answers: I3AuditResponseData,
                version: I3AuditAnswersVersion,
            }),
        )
        .query(async ({ ctx, input: { formInstanceId } }) => {
            return I3OfficerAudits.requireDraftById(ctx, formInstanceId);
        }),

    /**
     * One audit's differences from D4H, read live, in the shape `listCampaignDifferences` returns
     * with the audit's member the only entry.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the audit isn't in the organization, or the token doesn't
     * reach its D4H team.
     */
    listAuditDifferences: organizationProcedure({ i3Audit: ["view"] })
        .input(z.object({ auditId: I3AuditId.schema }))
        .output(I3AuditDifferences)
        .query(async ({ ctx, input: { auditId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3Audits.listAuditDifferences(ctx, { accessToken, auditId });
        }),

    /**
     * The organization's audits, newest submit first, withdrawn members' included. With a
     * `teamId`, only that team's audits.
     */
    listAudits: organizationProcedure({ i3Audit: ["view"] })
        .input(z.object({ teamId: TeamId.schema.optional() }))
        .output(z.array(I3AuditSummary))
        .query(async ({ ctx, input: { teamId } }) => {
            return I3Audits.listAudits(ctx, teamId);
        }),

    /**
     * A campaign's differences from D4H, read live, per submitted (and not withdrawn) member:
     * each with its fix and whether it can be applied, and the token's D4H Equipment UPDATE and
     * CREATE on the campaign's D4H team.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the campaign isn't in the organization, or the token doesn't
     * reach its D4H team.
     */
    listCampaignDifferences: organizationProcedure({ i3Audit: ["view"] })
        .input(z.object({ campaignId: I3AuditCampaignId.schema }))
        .output(I3AuditDifferences)
        .query(async ({ ctx, input: { campaignId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3Audits.listCampaignDifferences(ctx, { accessToken, campaignId });
        }),

    /**
     * The caller's standalone audits not yet submitted, newest first. With a `teamId`, only that
     * team's.
     */
    listDrafts: organizationProcedure({ i3Audit: ["create"] })
        .input(z.object({ teamId: TeamId.schema.optional() }))
        .output(z.array(I3AuditDraftSummary))
        .query(async ({ ctx, input: { teamId } }) => {
            return I3OfficerAudits.listDrafts(ctx, teamId);
        }),

    /**
     * Save the answers of one of the caller's standalone audit drafts.
     *
     * @throws TRPCError(NOT_FOUND) if it isn't a draft of the caller's in the organization.
     * @throws TRPCError(CONFLICT) if it has changed since the version the answers are based on.
     */
    saveDraft: organizationProcedure({ i3Audit: ["create"] })
        .input(
            z.object({
                formInstanceId: FormInstanceId.schema,
                formData: I3AuditResponseData,
                version: I3AuditSaveVersion,
            }),
        )
        .output(I3AuditSaveVersion)
        .mutation(async ({ ctx, input: { formInstanceId, formData, version } }) => {
            return I3OfficerAudits.saveDraft(ctx, { formInstanceId, answers: formData, version });
        }),

    /**
     * Start a standalone audit of one D4H member against a bundle, as the caller's draft. If they
     * already have one for the same team, member and bundle, that one is returned.
     *
     * @throws TRPCError(PRECONDITION_FAILED) if the caller has no personal D4H token here.
     * @throws TRPCError(NOT_FOUND) if the team or the bundle isn't in the organization, or the
     * token doesn't reach the team's D4H team.
     * @throws TRPCError(BAD_REQUEST) if the team isn't Active or has no D4H link, the bundle is
     * Deleted or has nothing to check for the team, or the member isn't in the D4H team.
     */
    startDraft: organizationProcedure({ i3Audit: ["create"] })
        .input(
            z.object({
                teamId: TeamId.schema,
                bundleId: I3BundleId.schema,
                d4hMemberId: z.number().int(),
            }),
        )
        .output(z.object({ formInstanceId: FormInstanceId.schema }))
        .mutation(async ({ ctx, input: { teamId, bundleId, d4hMemberId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);
            return I3OfficerAudits.startDraft(ctx, { accessToken, teamId, bundleId, d4hMemberId });
        }),

    /**
     * Submit one of the caller's standalone audit drafts: it becomes an audit, which can't be
     * changed afterwards.
     *
     * @throws TRPCError(NOT_FOUND) if it isn't a draft of the caller's in the organization.
     * @throws TRPCError(CONFLICT) if it has changed since the version the answers are based on.
     * @throws TRPCError(BAD_REQUEST) if something the form asks is unanswered, or a variant isn't
     * one the template offers.
     */
    submitDraft: organizationProcedure({ i3Audit: ["create"] })
        .input(
            z.object({
                formInstanceId: FormInstanceId.schema,
                formData: I3AuditResponseData,
                version: I3AuditSaveVersion,
            }),
        )
        .output(z.object({ auditId: I3AuditId.schema }))
        .mutation(async ({ ctx, input: { formInstanceId, formData, version } }) => {
            return I3OfficerAudits.submitDraft(ctx, { formInstanceId, answers: formData, version });
        }),
});
