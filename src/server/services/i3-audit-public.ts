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

import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { NOT_NEEDED, OTHER_VARIANT, type I3AuditSubject } from "@/lib/i3-audit-types";
import { answerErrors, ANY_VARIANT, EMPTY_ANSWER } from "@/lib/i3-audit-validate";
import {
    I3AuditHeldItem,
    I3AuditId,
    I3AuditResponseData,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { LogBatchId } from "@/lib/schemas/log-entry";
import { OrganizationId } from "@/lib/schemas/organization";
import { hashLinkToken } from "@/server/link-token";
import { createLogBatch } from "@/server/log-entry";
import { isPrismaRecordNotFound } from "@/server/prisma-errors";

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
    campaign: {
        select: {
            name: true,
            teamId: true,
            bundleId: true,
            bundle: { select: { name: true } },
            d4hTeamId: true,
            d4hTeamName: true,
            templates: true,
            sentBy: { select: { name: true } },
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

/** The campaign's templates. */
function templatesOf(request: TokenRequest): I3AuditTemplate[] {
    return z.array(I3AuditTemplate).parse(request.campaign.templates);
}

/**
 * Whether an answer covers everything the form asks, by the form's own rules
 * (`src/lib/i3-audit-validate.ts`): each held item, and each template the member holds none of.
 */
export function isI3AuditComplete(
    response: I3AuditResponseData,
    templates: readonly I3AuditTemplate[],
    heldItems: readonly I3AuditHeldItem[],
): boolean {
    const templateById = new Map(templates.map((template) => [template.id, template]));
    const heldTemplateIds = new Set(heldItems.map((item) => item.templateId));
    const answered = (errors: object) => Object.keys(errors).length === 0;

    const heldDone = heldItems.every((item) => {
        const template = templateById.get(item.templateId);
        return (
            !template ||
            answered(answerErrors(response.held[item.id] ?? EMPTY_ANSWER, template, item))
        );
    });
    const missingDone = templates
        .filter((template) => !heldTemplateIds.has(template.id))
        .every((template) =>
            answered(answerErrors(response.missing[template.id] ?? EMPTY_ANSWER, template, null)),
        );
    return heldDone && missingDone;
}

/**
 * An answer cut down to what the member was asked: held answers for their own held items, missing
 * answers for the templates they hold none of, and extra rows that name an item. Every answer kept
 * is kept as given, "Not sure" included.
 */
export function pruneI3AuditResponse(
    response: I3AuditResponseData,
    templates: readonly I3AuditTemplate[],
    heldItems: readonly I3AuditHeldItem[],
): I3AuditResponseData {
    const heldIds = new Set(heldItems.map((item) => item.id));
    const heldTemplateIds = new Set(heldItems.map((item) => item.templateId));
    const missingIds = new Set(
        templates
            .map((template) => template.id)
            .filter((templateId) => !heldTemplateIds.has(templateId)),
    );
    return {
        held: Object.fromEntries(Object.entries(response.held).filter(([id]) => heldIds.has(id))),
        missing: Object.fromEntries(
            Object.entries(response.missing).filter(([id]) => missingIds.has(id)),
        ),
        extras: response.extras.filter((extra) => extra.item.trim() !== ""),
        comments: response.comments,
    };
}

/** The variant ids an answer may hold besides the template's own: none, and the form's choices. */
const VARIANT_SENTINELS: ReadonlySet<string> = new Set([
    "",
    OTHER_VARIANT,
    ANY_VARIANT,
    NOT_NEEDED,
]);

/**
 * Refuse an answer whose `variantId` or `wantVariantId` is neither one of its template's offered
 * variants nor one of the form's own choices (none, Other, Any, Not needed). Answers for items the
 * member wasn't asked about are skipped: prune first.
 * @throws ValidationError naming the first unknown variant id.
 */
export function assertKnownI3AuditVariants(
    response: I3AuditResponseData,
    templates: readonly I3AuditTemplate[],
    heldItems: readonly I3AuditHeldItem[],
): void {
    const templateById = new Map(templates.map((template) => [template.id, template]));
    const heldById = new Map(heldItems.map((item) => [item.id, item]));
    const answers = [
        ...Object.entries(response.held).map(
            ([id, answer]) => [heldById.get(id)?.templateId, answer] as const,
        ),
        ...Object.entries(response.missing),
    ];
    for (const [templateId, answer] of answers) {
        const template = templateId === undefined ? undefined : templateById.get(templateId);
        if (!template) continue;
        const offered = new Set(template.variants.map((variant) => variant.id));
        for (const variantId of [answer.variantId, answer.wantVariantId]) {
            if (!VARIANT_SENTINELS.has(variantId) && !offered.has(variantId)) {
                throw new ValidationError(
                    `"${variantId}" isn't one of the choices for ${template.name}.`,
                );
            }
        }
    }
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
            requestedBy: request.campaign.sentBy?.name || UNKNOWN_SENDER,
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
 * Autosave the member's working copy. Writes only while the form is a Draft, so a save landing
 * after a submit is refused (decision 9). Also stamps `openedAt`, in case the page's open call was
 * lost. Not logged.
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request.
 * @throws ConflictError if the form has been submitted.
 */
export async function saveI3AuditDraftByToken(
    ctx: PublicContext,
    link: I3AuditLink,
    formData: I3AuditResponseData,
): Promise<void> {
    const request = await requireRequestByToken(ctx, link);

    const { count } = await ctx.prisma.formInstance.updateMany({
        where: { id: request.formInstanceId, formStatus: "Draft" },
        data: { formData, updatedAt: new Date() },
    });
    if (count === 0) {
        throw new ConflictError("This self-audit has already been sent in.");
    }
    await stampOpened(ctx, request);
}

/**
 * Submit the member's answers: the working copy becomes the request's `I3Audit`, created by the
 * first submit and updated by a later one, and the form leaves Draft. One transaction, logged
 * against the audit. It's guarded on the form being a Draft, the member not withdrawn, the campaign
 * Active, and the audit (or its absence) being as read, so a submit, withdraw or archive that lands
 * after the link check refuses it and nothing is written (decision 9). What's stored is pruned to
 * what the member was asked (`pruneI3AuditResponse`).
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request, or stops being valid
 * before the write.
 * @throws ConflictError if the form has already been submitted.
 * @throws ValidationError if the answers leave something the form asks unanswered, or pick a
 * variant the template doesn't offer.
 */
export async function submitI3AuditByToken(
    ctx: PublicContext,
    link: I3AuditLink,
    submitted: I3AuditResponseData,
): Promise<void> {
    const request = await requireRequestByToken(ctx, link);

    // Before completeness: a repeat submit is a conflict, whatever it carries.
    if (request.formInstance.formStatus !== "Draft") {
        throw new ConflictError("This self-audit has already been sent in.");
    }
    const templates = templatesOf(request);
    const heldItems = z.array(I3AuditHeldItem).parse(request.heldItems);
    const formData = pruneI3AuditResponse(submitted, templates, heldItems);
    assertKnownI3AuditVariants(formData, templates, heldItems);
    if (!isI3AuditComplete(formData, templates, heldItems)) {
        throw new ValidationError("Some questions haven't been answered yet.");
    }

    const { openBatch, logCtx } = memberLogContext(ctx, request);
    const now = new Date();
    const { campaign } = request;
    const auditId = request.audit?.id ?? I3AuditId.create();
    const submission = {
        memberName: request.memberName,
        heldItems,
        answers: formData,
        auditor: "Member",
        recordedById: null,
        submittedAt: now,
    } as const;
    await ctx.prisma
        .$transaction([
            openBatch,
            // Locks the campaign's row, as `lockCampaign` in `i3-audit-campaigns.ts` does: a delete
            // waits for this submit and sees its audit, or this waits for the delete and is refused.
            ctx.prisma.i3AuditCampaign.update({
                where: { id: request.campaignId, status: "Active" },
                data: { updatedAt: now },
            }),
            ctx.prisma.formInstance.update({
                where: { id: request.formInstanceId, formStatus: "Draft" },
                data: { formData, formStatus: "Submitted" },
            }),
            ctx.prisma.i3AuditRequest.update({
                where: {
                    id: request.id,
                    withdrawnAt: null,
                    audit: { is: request.audit ? { id: auditId } : null },
                },
                data: { openedAt: request.openedAt ?? now },
            }),
            ctx.prisma.i3Audit.upsert({
                where: { requestId: request.id },
                create: {
                    ...submission,
                    id: auditId,
                    organizationId: request.organizationId,
                    teamId: campaign.teamId,
                    d4hTeamId: campaign.d4hTeamId,
                    d4hTeamName: campaign.d4hTeamName,
                    campaignId: request.campaignId,
                    requestId: request.id,
                    d4hMemberId: request.d4hMemberId,
                    bundleId: campaign.bundleId,
                    templates,
                    formInstanceId: request.formInstanceId,
                },
                update: submission,
            }),
            logCtx.logEvent({
                action: request.audit ? "Update" : "Create",
                objectType: "I3Audit",
                objectId: auditId,
                description: `Audit submitted by ${request.memberName} (${campaign.d4hTeamName})`,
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
            // A withdraw, an archive, a delete or another submit landed between the checks above
            // and this write. All but the last leave the link dead, so it's refused as one.
            if (isPrismaRecordNotFound(error)) {
                await requireRequestByToken(ctx, link);
                throw new ConflictError("This self-audit has already been sent in.");
            }
            throw error;
        });
}

/**
 * Let the member change their submitted answers: the form goes back to Draft (decision 10).
 * The request's `I3Audit` is left alone, so the last submitted answers stand until they submit
 * again. A no-op if the form is already a Draft. Logged against the request.
 * @throws NotFoundError(LINK_NOT_VALID) if the link names no live request.
 */
export async function reopenI3AuditByToken(ctx: PublicContext, link: I3AuditLink): Promise<void> {
    const request = await requireRequestByToken(ctx, link);
    if (request.formInstance.formStatus !== "Submitted") return;

    const { openBatch, logCtx } = memberLogContext(ctx, request);
    await ctx.prisma
        .$transaction([
            openBatch,
            ctx.prisma.formInstance.update({
                where: { id: request.formInstanceId, formStatus: "Submitted" },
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
        .catch((error: unknown) => {
            // Another tab reopened it first: what was asked for already holds.
            if (isPrismaRecordNotFound(error)) return;
            throw error;
        });
}
