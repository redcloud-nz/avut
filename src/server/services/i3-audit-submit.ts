/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * What submitting an I3 audit does, whoever fills it in: checking the answers, and writing a
 * campaign request's `I3Audit`. The member's side, through the emailed link, is in
 * `i3-audit-public.ts`.
 */

import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ValidationError } from "@/lib/errors";
import { NOT_NEEDED, OTHER_VARIANT } from "@/lib/i3-audit-types";
import { answerErrors, ANY_VARIANT, EMPTY_ANSWER } from "@/lib/i3-audit-validate";
import {
    I3AuditId,
    type I3AuditHeldItem,
    type I3AuditResponseData,
    type I3AuditTemplate,
} from "@/lib/schemas/i3-audit";

import { type OrgServiceContext } from "./service-context";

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
 * The answers to store for a submit: pruned to what was asked (`pruneI3AuditResponse`), and checked.
 * @throws ValidationError if they leave something the form asks unanswered, or pick a variant the
 * template doesn't offer.
 */
export function checkI3AuditResponse(
    submitted: I3AuditResponseData,
    templates: readonly I3AuditTemplate[],
    heldItems: readonly I3AuditHeldItem[],
): I3AuditResponseData {
    const answers = pruneI3AuditResponse(submitted, templates, heldItems);
    assertKnownI3AuditVariants(answers, templates, heldItems);
    if (!isI3AuditComplete(answers, templates, heldItems)) {
        throw new ValidationError("Some questions haven't been answered yet.");
    }
    return answers;
}

/** The request being submitted, as read before the write. */
interface SubmittedRequest {
    id: string;
    organizationId: string;
    campaignId: string;
    d4hMemberId: number;
    memberName: string;
    openedAt: Date | null;
    formInstanceId: string;
    /** Null until the first submit. */
    audit: { id: string } | null;
    campaign: {
        teamId: string;
        bundleId: string | null;
        d4hTeamId: number;
        d4hTeamName: string;
    };
}

/**
 * The writes that submit a campaign request's form, for the caller's `$transaction([...])` with its
 * log entry: the answers become the request's `I3Audit`, created by the first submit and updated by
 * a later one, and the form leaves Draft. They're guarded on the form being a Draft, the member not
 * withdrawn, the campaign Active, the audit (or its absence) being as read, and the caller's own
 * `guards`. If any of those changed since the read, a write throws Prisma's "record not found"
 * (`isPrismaRecordNotFound`) and nothing is written.
 *
 * `answers` come from `checkI3AuditResponse`. Only a member's own submit stamps `openedAt`, which
 * records the member opening their form.
 */
export function i3AuditSubmitWrites(
    ctx: Pick<OrgServiceContext, "prisma">,
    {
        request,
        templates,
        heldItems,
        answers,
        submittedBy,
        guards,
    }: {
        request: SubmittedRequest;
        templates: I3AuditTemplate[];
        heldItems: I3AuditHeldItem[];
        answers: I3AuditResponseData;
        submittedBy:
            | { auditor: "Member"; recordedById: null }
            | { auditor: "Officer"; recordedById: string };
        guards: {
            /**
             * Who must hold the form: null for the member, through their link. An officer's submit
             * adds that its answers are up to date (`OR`).
             */
            formInstance: { userId: string | null; OR?: Prisma.FormInstanceWhereInput[] };
            /** The link a member's submit came through; omitted for an officer's. */
            request: { tokenHash?: string };
        };
    },
) {
    const now = new Date();
    const { campaign } = request;
    const auditId = request.audit?.id ?? I3AuditId.create();
    const submission = {
        memberName: request.memberName,
        heldItems,
        answers,
        ...submittedBy,
        submittedAt: now,
    };
    const writes = [
        // Locks the campaign's row, as `lockCampaign` in `i3-audit-campaigns.ts` does: a delete
        // waits for this submit and sees its audit, or this waits for the delete and is refused.
        ctx.prisma.i3AuditCampaign.update({
            where: { id: request.campaignId, status: "Active" },
            data: { updatedAt: now },
        }),
        ctx.prisma.formInstance.update({
            where: { ...guards.formInstance, id: request.formInstanceId, formStatus: "Draft" },
            data: { formData: answers, formStatus: "Submitted" },
        }),
        ctx.prisma.i3AuditRequest.update({
            where: {
                ...guards.request,
                id: request.id,
                withdrawnAt: null,
                audit: { is: request.audit ? { id: auditId } : null },
            },
            data: {
                updatedAt: now,
                ...(submittedBy.auditor === "Member" && { openedAt: request.openedAt ?? now }),
            },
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
    ];
    return { auditId, writes };
}
