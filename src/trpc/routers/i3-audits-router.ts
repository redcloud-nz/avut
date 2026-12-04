/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { I3AuditApplyResult, I3AuditDifferences } from "@/lib/i3-audit-differences";
import {
    I3AuditCampaignId,
    I3AuditHeldItem,
    I3AuditId,
    I3Auditor,
    I3AuditRequestId,
    I3AuditResponseData,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { I3BundleRef } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { recordStatusSchema } from "@/lib/validation";
import { getConfiguredD4HAccessToken } from "@/server/d4h-access-token";
import * as I3Audits from "@/server/services/i3-audits";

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
});
