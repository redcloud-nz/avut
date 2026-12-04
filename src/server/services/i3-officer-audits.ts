/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * I3 audits an equipment officer fills in, in the app. See
 * `docs/plans/2026-12-05-officer-audits.md`.
 *
 * An officer holds a campaign member's form by claiming it: the form's `userId` is theirs, and the
 * member's emailed link is cleared. Only the officer holding the form can save or submit it.
 */

import "server-only";

import * as z from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import {
    I3AuditCampaignId,
    I3AuditHeldItem,
    I3AuditId,
    I3AuditResponseData,
    I3AuditTemplate,
    type I3Auditor,
    type I3AuditRequestId,
} from "@/lib/schemas/i3-audit";
import { TeamId } from "@/lib/schemas/team";
import { UserRef } from "@/lib/schemas/user";
import type { RecordStatus } from "@/lib/validation";
import { isPrismaRecordNotFound } from "@/server/prisma-errors";

import { lockCampaign, requireActive } from "./i3-audit-campaigns";
import { checkI3AuditResponse, i3AuditSubmitWrites } from "./i3-audit-submit";
import { hasLiveLink } from "./i3-audits";
import type { OrgServiceContext } from "./service-context";

/** A campaign member's form, as an officer sees it. Never carries the token hash. */
export type I3AuditRequestForm = {
    campaign: {
        id: I3AuditCampaignId;
        name: string;
        status: RecordStatus;
        auditor: I3Auditor;
        /** Null while a Draft. */
        sentAt: Date | null;
        teamId: TeamId;
        d4hTeamName: string;
    };
    memberName: string;
    /** Set while the member is withdrawn from the campaign. */
    withdrawnAt: Date | null;
    /** The bundle's name, or the campaign's once the bundle is purged. */
    bundleName: string;
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    /** The working copy. */
    answers: I3AuditResponseData;
    formStatus: string;
    /** The officer holding the form; still set once they've submitted it. */
    officer: UserRef | null;
    /** Whether the member has an emailed link that a claim would end. */
    hasLiveLink: boolean;
    /** Null until the first submit. */
    audit: { id: I3AuditId; auditor: I3Auditor } | null;
};

/**
 * A campaign member's form: what they're asked, the answers so far, and who holds it.
 *
 * @throws NotFoundError if the request isn't in the organization.
 */
export async function getRequestForm(
    ctx: OrgServiceContext,
    requestId: I3AuditRequestId,
    tx: Prisma.TransactionClient = ctx.prisma,
): Promise<I3AuditRequestForm> {
    const request = await tx.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: {
            memberName: true,
            heldItems: true,
            tokenHash: true,
            expiresAt: true,
            withdrawnAt: true,
            audit: { select: { id: true, auditor: true } },
            campaign: {
                select: {
                    id: true,
                    name: true,
                    status: true,
                    auditor: true,
                    sentAt: true,
                    teamId: true,
                    d4hTeamName: true,
                    templates: true,
                    bundle: { select: { name: true } },
                },
            },
            formInstance: {
                select: {
                    formData: true,
                    formStatus: true,
                    user: { select: { id: true, name: true } },
                },
            },
        },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);

    const { audit, formInstance } = request;
    const { bundle, templates, ...campaign } = request.campaign;
    return {
        campaign: {
            ...campaign,
            id: I3AuditCampaignId.schema.parse(campaign.id),
            teamId: TeamId.schema.parse(campaign.teamId),
        },
        memberName: request.memberName,
        withdrawnAt: request.withdrawnAt,
        bundleName: bundle?.name ?? campaign.name,
        templates: z.array(I3AuditTemplate).parse(templates),
        heldItems: z.array(I3AuditHeldItem).parse(request.heldItems),
        answers: I3AuditResponseData.parse(formInstance.formData),
        formStatus: formInstance.formStatus,
        officer: formInstance.user && UserRef.schema.parse(formInstance.user),
        hasLiveLink: hasLiveLink(request),
        audit: audit && { id: I3AuditId.schema.parse(audit.id), auditor: audit.auditor },
    };
}

/**
 * Take a campaign member's form: it becomes the caller's Draft, and the member's emailed link stops
 * working (decision 2 of the plan). The answers so far are kept, whoever gave them, and so is
 * `openedAt`, which records the member opening their form. An officer's submitted audit is reopened
 * this way, and a form another officer holds is taken from them. Logged against the request, unless
 * the caller already holds the Draft: then nothing changes.
 *
 * @returns the form, as `getRequestForm` does.
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ValidationError if the campaign is a Draft or isn't Active, or the member is withdrawn or
 * has submitted their own audit.
 * @throws ConflictError if the campaign was archived or deleted since it was read.
 */
export async function claimRequest(
    ctx: OrgServiceContext,
    requestId: I3AuditRequestId,
): Promise<I3AuditRequestForm> {
    const { campaign, memberName } = await getRequestForm(ctx, requestId);
    requireActive(campaign);
    if (campaign.sentAt === null) {
        throw new ValidationError(`Audit Campaign ${campaign.name} hasn't been sent yet.`);
    }

    return ctx.prisma.$transaction(async (tx) => {
        // A submit locks the campaign too, so one that ran meanwhile is seen here.
        await lockCampaign(ctx, tx, campaign);
        const before = await getRequestForm(ctx, requestId, tx);
        if (before.audit?.auditor === "Member") {
            throw new ValidationError(
                `${memberName} has submitted their own audit, so it can't be taken over.`,
            );
        }

        const { count } = await tx.i3AuditRequest.updateMany({
            where: { id: requestId, organizationId: ctx.organizationId, withdrawnAt: null },
            data: { tokenHash: null, expiresAt: null },
        });
        if (count === 0) throw new ValidationError(`${memberName} has been withdrawn.`);
        if (before.officer?.id === ctx.userId && before.formStatus === "Draft") return before;

        await tx.formInstance.updateMany({
            where: { i3AuditRequest: { id: requestId } },
            data: { userId: ctx.userId, formStatus: "Draft" },
        });
        await ctx.logEvent(
            {
                action: "Update",
                objectType: "I3AuditRequest",
                objectId: requestId,
                description: `Audit for ${memberName} ${before.hasLiveLink ? "taken over" : "started"}`,
                refs: [{ objectType: "I3AuditCampaign", objectId: campaign.id, role: "context" }],
            },
            tx,
        );
        // Read after the write: whoever had the form may have saved answers up to then.
        return getRequestForm(ctx, requestId, tx);
    });
}

/** What a save or submit says when the caller can't write the form (any more). */
const formNotHeld = () =>
    new ConflictError(
        "This audit can't be changed here any more: it was submitted, taken over or withdrawn, or its campaign is no longer active.",
    );

/**
 * Save the answers of a form the caller holds. Not logged.
 *
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ConflictError if the form isn't a Draft the caller holds, the member is withdrawn, or the
 * campaign isn't Active.
 */
export async function saveRequestForm(
    ctx: OrgServiceContext,
    { requestId, formData }: { requestId: I3AuditRequestId; formData: I3AuditResponseData },
): Promise<void> {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: { formInstanceId: true },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);

    const { count } = await ctx.prisma.formInstance.updateMany({
        where: {
            id: request.formInstanceId,
            userId: ctx.userId,
            formStatus: "Draft",
            i3AuditRequest: { withdrawnAt: null, campaign: { status: "Active" } },
        },
        data: { formData, updatedAt: new Date() },
    });
    if (count === 0) throw formNotHeld();
}

/**
 * Submit a form the caller holds (`i3AuditSubmitWrites`): its answers become the member's audit,
 * recorded by the caller, or update the one an officer submitted before. Logged against the audit.
 *
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ConflictError if the form isn't a Draft the caller holds, the member is withdrawn, or the
 * campaign isn't Active.
 * @throws ValidationError if the answers leave something the form asks unanswered, or pick a
 * variant the template doesn't offer.
 */
export async function submitRequestForm(
    ctx: OrgServiceContext,
    { requestId, formData }: { requestId: I3AuditRequestId; formData: I3AuditResponseData },
): Promise<{ auditId: I3AuditId; campaignId: I3AuditCampaignId }> {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: {
            id: true,
            organizationId: true,
            campaignId: true,
            d4hMemberId: true,
            memberName: true,
            heldItems: true,
            openedAt: true,
            formInstanceId: true,
            audit: { select: { id: true } },
            formInstance: { select: { userId: true, formStatus: true } },
            campaign: {
                select: {
                    teamId: true,
                    bundleId: true,
                    d4hTeamId: true,
                    d4hTeamName: true,
                    templates: true,
                },
            },
        },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);
    // Before completeness: a form the caller doesn't hold is a conflict, whatever it carries.
    const { formInstance, campaign } = request;
    if (formInstance.userId !== ctx.userId || formInstance.formStatus !== "Draft") {
        throw formNotHeld();
    }

    const templates = z.array(I3AuditTemplate).parse(campaign.templates);
    const heldItems = z.array(I3AuditHeldItem).parse(request.heldItems);
    const answers = checkI3AuditResponse(formData, templates, heldItems);
    const { auditId, writes } = i3AuditSubmitWrites(ctx, {
        request,
        templates,
        heldItems,
        answers,
        submittedBy: { auditor: "Officer", recordedById: ctx.userId },
        guards: { formInstance: { userId: ctx.userId }, request: {} },
    });
    await ctx.prisma
        .$transaction([
            ...writes,
            ctx.logEvent({
                action: request.audit ? "Update" : "Create",
                objectType: "I3Audit",
                objectId: auditId,
                description: `Audit submitted for ${request.memberName} (${campaign.d4hTeamName})`,
                refs: [
                    { objectType: "I3AuditRequest", objectId: requestId, role: "context" },
                    {
                        objectType: "I3AuditCampaign",
                        objectId: request.campaignId,
                        role: "context",
                    },
                ],
            }),
        ])
        .catch((error: unknown) => {
            // A claim, a withdraw, an archive, a delete or another submit landed since the read.
            if (isPrismaRecordNotFound(error)) throw formNotHeld();
            throw error;
        });
    return {
        auditId: I3AuditId.schema.parse(auditId),
        campaignId: I3AuditCampaignId.schema.parse(request.campaignId),
    };
}
