/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * The member's side of an I3 audit: everything the emailed link
 * (`/forms/<org slug>/d4h-i3-self-audit/<token>`) reaches, with no account. See
 * `docs/plans/2026-11-25-kit-check-send.md`, decisions 7–11, and
 * `docs/plans/2026-11-27-self-audit-campaigns.md`, decision 2.
 *
 * Every call hashes the link token and finds the request holding that hash with an expiry still
 * ahead, in the organisation the URL's slug names. An unknown token, one replaced by a resend, an
 * expired one, a withdrawn member's, and one under another organisation's slug all get the same
 * answer: `not-found`
 * from the read, `NotFoundError(LINK_NOT_VALID)` from the writes. The admin side
 * (create, send, track) is in `i3-audit-campaigns.ts`.
 */

import "server-only";

import * as z from "zod";

import { ConflictError, NotFoundError } from "@/lib/errors";
import { type I3AuditSubject } from "@/lib/i3-audit-types";
import { I3AuditHeldItem, I3AuditResponseData, I3AuditTemplate } from "@/lib/schemas/i3-audit";
import { LogBatchId } from "@/lib/schemas/log-entry";
import { OrganizationId } from "@/lib/schemas/organization";
import { hashLinkToken } from "@/server/link-token";
import { createLogBatch } from "@/server/log-entry";
import { isPrismaRecordNotFound } from "@/server/prisma-errors";

import { checkI3AuditResponse, i3AuditSubmitWrites } from "./i3-audit-submit";
import { unattendedOrgContext, type OrgServiceContext } from "./service-context";

type PublicContext = Pick<OrgServiceContext, "prisma">;

/** What an I3 audit link carries: the organisation's slug and the link token. */
export interface I3AuditLink {
    slug: string;
    token: string;
}

/** What every write says for a token that finds no live request. */
export const LINK_NOT_VALID = "This link has expired or isn't valid.";

/** Who's asking, when the sender's account is gone. */
const UNKNOWN_SENDER = "the team equipment officer";

/** The member's form, as the public page reads it. */
export type I3AuditByToken =
    | { state: "not-found" }
    | {
          state: "ok";
          subject: I3AuditSubject;
          /** The campaign's templates, as snapshotted at create (decision 6a). */
          templates: I3AuditTemplate[];
          heldItems: I3AuditHeldItem[];
          /** The working copy. */
          formData: I3AuditResponseData;
          /** `Draft` while being answered (or reopened), `Submitted` once sent in. */
          formStatus: "Draft" | "Submitted";
          /** The last submitted answer (decision 10); null until the first submit. */
          submittedData: I3AuditResponseData | null;
          submittedAt: Date | null;
          expiresAt: Date;
      };

const requestSelect = {
    id: true,
    organizationId: true,
    campaignId: true,
    d4hMemberId: true,
    memberName: true,
    heldItems: true,
    expiresAt: true,
    openedAt: true,
    formInstanceId: true,
    audit: { select: { id: true, answers: true, submittedAt: true } },
    organization: { select: { slug: true } },
    formInstance: { select: { formData: true, formStatus: true } },
    sentBy: { select: { name: true } },
    campaign: {
        select: {
            name: true,
            teamId: true,
            bundleId: true,
            bundle: { select: { name: true } },
            d4hTeamId: true,
            d4hTeamName: true,
            templates: true,
        },
    },
} as const;

/**
 * The live request a link names, or `null` (unknown, replaced or expired token, a withdrawn
 * request, or a slug that isn't the token's organisation's).
 */
async function findRequestByToken(ctx: PublicContext, { slug, token }: I3AuditLink) {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        // Withdrawing clears the token too; this keeps a withdrawn request dead regardless. An
        // archived or deleted campaign's links stop working, but keep their tokens, so restoring
        // it brings back any link that hasn't expired.
        where: {
            tokenHash: hashLinkToken(token),
            expiresAt: { gt: new Date() },
            withdrawnAt: null,
            campaign: { status: "Active" },
        },
        select: requestSelect,
    });
    return request && request.organization.slug === slug ? request : null;
}

type TokenRequest = NonNullable<Awaited<ReturnType<typeof findRequestByToken>>>;

/** @throws NotFoundError(LINK_NOT_VALID) if the link names no live request. */
async function requireRequestByToken(ctx: PublicContext, link: I3AuditLink): Promise<TokenRequest> {
    const request = await findRequestByToken(ctx, link);
    if (!request) throw new NotFoundError(LINK_NOT_VALID);
    return request;
}

/**
 * Refuse a write because the form has been sent in. The link is checked again first: an officer
 * taking the form over, a withdraw, an archive or a resend ends the link, and the member is told
 * that instead.
 * @throws NotFoundError(LINK_NOT_VALID) if the link no longer names a live request.
 * @throws ConflictError otherwise.
 */
async function refuseAlreadySentIn(ctx: PublicContext, link: I3AuditLink): Promise<never> {
    await requireRequestByToken(ctx, link);
    throw new ConflictError("This self-audit has already been sent in.");
}

/** The campaign's templates. */
function templatesOf(request: TokenRequest): I3AuditTemplate[] {
    return z.array(I3AuditTemplate).parse(request.campaign.templates);
}

/**
 * The actor-less log context for the member's submit and reopen (decision 11), and its batch's
 * create, which goes first in the same transaction so a refused write leaves no empty batch.
 */
function memberLogContext(ctx: PublicContext, request: TokenRequest) {
    const id = LogBatchId.create();
    const actorLabel = `${request.memberName} (${request.campaign.d4hTeamName})`;
    return {
        openBatch: createLogBatch(
            { id, operationKey: "public-form-submission", actorLabel },
            ctx.prisma,
        ),
        logCtx: unattendedOrgContext(
            ctx.prisma,
            OrganizationId.schema.parse(request.organizationId),
            { id, actorLabel },
        ),
    };
}

/**
 * The member's form for a link token: who it's for and who asked, what they're asked (the
 * snapshot), and their answers so far. Nothing else about the organization or other members.
 * Reads only: opening the link changes nothing (decision 7).
 */
export async function getI3AuditByToken(
    ctx: PublicContext,
    link: I3AuditLink,
): Promise<I3AuditByToken> {
    const request = await findRequestByToken(ctx, link);
    if (!request) return { state: "not-found" };

    return {
        state: "ok",
        subject: {
            memberName: request.memberName,
            teamName: request.campaign.d4hTeamName,
            // Once the bundle is purged, the campaign's name stands in, as in the member's email.
            bundleName: request.campaign.bundle?.name ?? request.campaign.name,
            // Whoever last sent this member their link (decision 11 of
            // `docs/plans/2026-12-05-i3-campaign-no-draft.md`).
            requestedBy: request.sentBy?.name || UNKNOWN_SENDER,
        },
        templates: templatesOf(request),
        heldItems: z.array(I3AuditHeldItem).parse(request.heldItems),
        formData: I3AuditResponseData.parse(request.formInstance.formData),
        formStatus: request.formInstance.formStatus === "Submitted" ? "Submitted" : "Draft",
        submittedData: request.audit ? I3AuditResponseData.parse(request.audit.answers) : null,
        submittedAt: request.audit?.submittedAt ?? null,
        // The lookup only finds a request with an expiry ahead.
        expiresAt: request.expiresAt!,
    };
}

/** Stamp `openedAt`, unless it's already set. */
async function stampOpened(ctx: PublicContext, request: TokenRequest): Promise<void> {
    if (request.openedAt !== null) return;
    await ctx.prisma.i3AuditRequest.updateMany({
        where: { id: request.id, openedAt: null },
        data: { openedAt: new Date() },
    });
}

/**
 * Record that the member opened their form: `openedAt`, if unset. Idempotent. Called once by the
 * page on mount, not on GET, so a link scanner that only fetches the page leaves it unset.
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request.
 */
export async function openI3AuditByToken(ctx: PublicContext, link: I3AuditLink): Promise<void> {
    const request = await requireRequestByToken(ctx, link);
    await stampOpened(ctx, request);
}

/**
 * Autosave the member's working copy. Writes only while the form is a Draft no officer holds, so a
 * save landing after a submit (decision 9) or an officer's claim is refused. Also stamps
 * `openedAt`, in case the page's open call was lost. Not logged.
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request, or stops being valid
 * before the write.
 * @throws ConflictError if the form has been submitted.
 */
export async function saveI3AuditDraftByToken(
    ctx: PublicContext,
    link: I3AuditLink,
    formData: I3AuditResponseData,
): Promise<void> {
    const request = await requireRequestByToken(ctx, link);

    const { count } = await ctx.prisma.formInstance.updateMany({
        where: { id: request.formInstanceId, formStatus: "Draft", userId: null },
        data: { formData, updatedAt: new Date() },
    });
    if (count === 0) await refuseAlreadySentIn(ctx, link);
    await stampOpened(ctx, request);
}

/**
 * Submit the member's answers (`i3AuditSubmitWrites`), logged against the audit. Guarded on no
 * officer holding the form and the link still being the request's, so a claim, resend, withdraw or
 * archive that lands after the link check refuses it and nothing is written.
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request, or stops being valid
 * before the write.
 * @throws ConflictError if the form has already been submitted.
 * @throws ValidationError if the answers leave something the form asks unanswered, or pick a
 * variant or size the template doesn't offer.
 */
export async function submitI3AuditByToken(
    ctx: PublicContext,
    link: I3AuditLink,
    submitted: I3AuditResponseData,
): Promise<void> {
    const request = await requireRequestByToken(ctx, link);

    // Before completeness: a repeat submit is a conflict, whatever it carries.
    if (request.formInstance.formStatus !== "Draft") {
        return refuseAlreadySentIn(ctx, link);
    }
    const templates = templatesOf(request);
    const heldItems = z.array(I3AuditHeldItem).parse(request.heldItems);
    const answers = checkI3AuditResponse(submitted, templates, heldItems);

    const { openBatch, logCtx } = memberLogContext(ctx, request);
    const { auditId, writes } = i3AuditSubmitWrites(ctx, {
        request,
        templates,
        heldItems,
        answers,
        submittedBy: { auditor: "Member", recordedById: null },
        guards: {
            formInstance: { userId: null },
            request: { tokenHash: hashLinkToken(link.token) },
        },
    });
    await ctx.prisma
        .$transaction([
            openBatch,
            ...writes,
            logCtx.logEvent({
                action: request.audit ? "Update" : "Create",
                objectType: "I3Audit",
                objectId: auditId,
                description: `Audit submitted by ${request.memberName} (${request.campaign.d4hTeamName})`,
                refs: [
                    { objectType: "I3AuditRequest", objectId: request.id, role: "context" },
                    {
                        objectType: "I3AuditCampaign",
                        objectId: request.campaignId,
                        role: "context",
                    },
                ],
            }),
        ])
        .catch(async (error: unknown) => {
            // A claim, a resend, a withdraw, an archive, a delete or another submit landed between
            // the checks above and this write. All but the last leave the link dead.
            if (isPrismaRecordNotFound(error)) return refuseAlreadySentIn(ctx, link);
            throw error;
        });
}

/**
 * Let the member change their submitted answers: the form goes back to Draft (decision 10).
 * The request's `I3Audit` is left alone, so the last submitted answers stand until they submit
 * again. A no-op if the form is already a Draft. Logged against the request.
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request, or an officer takes the
 * form over before the write.
 */
export async function reopenI3AuditByToken(ctx: PublicContext, link: I3AuditLink): Promise<void> {
    const request = await requireRequestByToken(ctx, link);
    if (request.formInstance.formStatus !== "Submitted") return;

    const { openBatch, logCtx } = memberLogContext(ctx, request);
    await ctx.prisma
        .$transaction([
            openBatch,
            ctx.prisma.formInstance.update({
                where: { id: request.formInstanceId, formStatus: "Submitted", userId: null },
                data: { formStatus: "Draft" },
            }),
            logCtx.logEvent({
                action: "Update",
                objectType: "I3AuditRequest",
                objectId: request.id,
                description: `Audit reopened by ${request.memberName} (${request.campaign.d4hTeamName})`,
                refs: [
                    {
                        objectType: "I3AuditCampaign",
                        objectId: request.campaignId,
                        role: "context",
                    },
                ],
            }),
        ])
        .catch(async (error: unknown) => {
            if (!isPrismaRecordNotFound(error)) throw error;
            // An officer took the form over, which ended the link. Otherwise another tab reopened
            // it first: what was asked for already holds.
            await requireRequestByToken(ctx, link);
        });
}
