/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import {
    NOT_NEEDED,
    OTHER_VARIANT,
    type I3AuditAnswer,
    type I3AuditHeldItem,
    type I3AuditProposal,
    type I3AuditProposalAnswer,
    type I3AuditResponse,
    type I3AuditTemplate,
} from "@/lib/i3-audit-types";
import type {
    I3AuditAnswerData,
    I3AuditHeldAnswerData,
    I3AuditIssue,
    I3AuditMissingAnswerData,
    I3AuditResponseData,
} from "@/lib/schemas/i3-audit";

/** Who the form speaks to: the member about their own kit, or an officer about the member's. */
export type I3AuditVoice = "member" | "officer";

/** The variant id a member picks for a template with no variants: any one of it. */
export const ANY_VARIANT = "any";

export const EMPTY_ANSWER: I3AuditAnswer = {
    has: null,
    serial: "",
    variantId: "",
    replace: false,
    replaceWith: null,
    wantVariantId: "",
    size: "",
    notes: "",
};

/** The answer fields a check can ask for, beyond the free notes. */
export type I3AuditField = Exclude<keyof I3AuditAnswer, "notes">;

/** Which follow-up fields an answer shows, given what it says so far. */
export function visibleFields(
    answer: I3AuditAnswer,
    template: I3AuditTemplate,
    held: I3AuditHeldItem | null,
): Set<I3AuditField> {
    const fields = new Set<I3AuditField>(["has"]);
    const hasVariants = template.variants.length > 0;
    if (answer.has === "yes") {
        if (held ? held.problems.includes("serial") : template.requireSN) fields.add("serial");
        // Only with variants to pick from: otherwise the only choice would be "Other".
        if (hasVariants && (held ? held.problems.includes("variant") : true))
            fields.add("variantId");
        fields.add("replace");
        if (answer.replace) {
            // Same-or-different only means something when there are variants to differ by.
            if (hasVariants) fields.add("replaceWith");
            if (answer.replaceWith === "different" && hasVariants) fields.add("wantVariantId");
            if (answer.replaceWith !== null || !hasVariants) fields.add("size");
        }
    } else if (answer.has === "no" && !template.optional) {
        // An optional item (only some members hold one) asks nothing more of a No.
        fields.add("wantVariantId");
        if (answer.wantVariantId !== "" && answer.wantVariantId !== NOT_NEEDED) fields.add("size");
    }
    return fields;
}

/** The visible fields still to fill in, each with what to tell whoever is filling in the form. */
export function answerErrors(
    answer: I3AuditAnswer,
    template: I3AuditTemplate,
    held: I3AuditHeldItem | null,
    voice: I3AuditVoice = "member",
): Partial<Record<I3AuditField, string>> {
    const they = voice === "member" ? "you" : "they";
    const their = voice === "member" ? "your" : "their";
    const visible = visibleFields(answer, template, held);
    const errors: Partial<Record<I3AuditField, string>> = {};
    if (answer.has === null) errors.has = "Please answer this one.";
    if (visible.has("serial") && answer.serial.trim() === "")
        errors.serial = "Please add the serial number.";
    if (visible.has("variantId") && answer.variantId === "")
        errors.variantId = `Please pick which one ${they} have.`;
    if (visible.has("replaceWith") && answer.replaceWith === null)
        errors.replaceWith = `Same as ${they} have, or a different one?`;
    if (visible.has("wantVariantId") && answer.wantVariantId === "")
        errors.wantVariantId =
            answer.has === "no"
                ? `Please pick one, or say ${they} don't need one.`
                : "Please pick one.";
    if (visible.has("size") && !template.sizeOptional && answer.size.trim() === "")
        errors.size = `Please give ${their} size.`;
    return errors;
}

export const EMPTY_PROPOSAL_ANSWER: I3AuditProposalAnswer = {
    interest: null,
    fit: "",
    size: "",
    notes: "",
};

/** The fit an answer is sizing against: the one picked, or the only one there is. */
export function proposalFit(
    answer: I3AuditProposalAnswer,
    proposal: I3AuditProposal,
): I3AuditProposal["fits"][number] | null {
    if (proposal.fits.length === 1) return proposal.fits[0];
    return proposal.fits.find((fit) => fit.id === answer.fit) ?? null;
}

/**
 * What a proposal answer still needs: whether they'd use one, then (if they would) the fit when
 * there's a choice, then a size from that fit.
 */
export function proposalErrors(
    answer: I3AuditProposalAnswer,
    proposal: I3AuditProposal,
): { interest?: string; fit?: string; size?: string } {
    if (answer.interest === null) return { interest: "Please answer this one." };
    if (answer.interest !== "yes" || proposal.fits.length === 0) return {};
    const fit = proposalFit(answer, proposal);
    if (!fit) return { fit: "Please pick a fit." };
    if (fit.sizes.length > 0 && answer.size === "") return { size: "Please give your size." };
    return {};
}

/** Whether an answer asks for a new item. */
export function wantsOne(answer: I3AuditAnswer): boolean {
    if (answer.has === "yes") return answer.replace;
    if (answer.has === "no")
        return answer.wantVariantId !== "" && answer.wantVariantId !== NOT_NEEDED;
    return false;
}

/**
 * The form's response as the procedures take it. Only the demo offers "Using my own" and considered
 * items, so `own` never comes up and `proposals` is dropped.
 */
export function toResponseData({
    held,
    missing,
    extras,
    comments,
}: I3AuditResponse): I3AuditResponseData {
    return { held: toAnswersData(held), missing: toAnswersData(missing), extras, comments };
}

function toAnswersData(answers: Record<string, I3AuditAnswer>): Record<string, I3AuditAnswerData> {
    return Object.fromEntries(
        Object.entries(answers).map(([key, { has, ...rest }]) => [
            key,
            { ...rest, has: has === "own" ? null : has },
        ]),
    );
}

// The checklist answer (`docs/plans/2026-12-06-i3-audit-checklist.md`), beside the answer above
// until everything switches over to it. The `…Next` names then drop their suffix.

/** The size of a need that gives none. */
export const NO_SIZE = "No size given";

export const EMPTY_HELD_ANSWER: I3AuditHeldAnswerData = {
    check: null,
    issues: [],
    serial: "",
    variantId: "",
    need: null,
    sameSize: null,
    size: "",
    notes: "",
};

export const EMPTY_MISSING_ANSWER: I3AuditMissingAnswerData = {
    has: null,
    serial: "",
    variantId: "",
    need: null,
    size: "",
    notes: "",
};

/** A held item's row: what D4H records, and the answer about it. */
export type I3AuditHeldRow = { kind: "held"; held: I3AuditHeldItem; answer: I3AuditHeldAnswerData };

/** A row for a bundle template D4H records nothing of. */
export type I3AuditMissingRow = { kind: "missing"; answer: I3AuditMissingAnswerData };

/** One row of the form, and its answer. */
export type I3AuditRow = I3AuditHeldRow | I3AuditMissingRow;

/** The fields a row can ask for, beyond the free notes. */
export type I3AuditRowField =
    | Exclude<keyof I3AuditHeldAnswerData, "notes">
    | Exclude<keyof I3AuditMissingAnswerData, "notes">;

/** The issues a template offers: "It's a different model or size" only when it has variants. */
export function offeredIssues(template: I3AuditTemplate): I3AuditIssue[] {
    return template.variants.length > 0
        ? ["not-held", "details", "serial", "replace"]
        : ["not-held", "serial", "replace"];
}

/** The issues a held answer raises: none unless it's Something's not right, and only offered ones. */
function issuesOf(answer: I3AuditHeldAnswerData, template: I3AuditTemplate): I3AuditIssue[] {
    if (answer.check !== "not-right") return [];
    const offered = offeredIssues(template);
    return answer.issues.filter((issue) => offered.includes(issue));
}

/**
 * Which fields a row asks, given what its answer says so far (decisions 1–3): the fields every
 * reader of an answer reads, and the only ones submit keeps.
 */
export function visibleFieldsNext(
    row: I3AuditRow,
    template: I3AuditTemplate,
): Set<I3AuditRowField> {
    const hasVariants = template.variants.length > 0;
    if (row.kind === "missing") {
        const { answer } = row;
        const fields = new Set<I3AuditRowField>(["has"]);
        if (answer.has === "yes") {
            if (hasVariants) fields.add("variantId");
            if (template.requireSN) fields.add("serial");
        } else if (answer.has === "no" && !template.optional) {
            // An optional item (only some members hold one) asks nothing more of a No.
            fields.add("need");
            if (answer.need === true) fields.add("size");
        }
        return fields;
    }

    const { held, answer } = row;
    const fields = new Set<I3AuditRowField>(["check"]);
    if (answer.check === null) return fields;
    if (answer.check === "not-right") fields.add("issues");
    const issues = issuesOf(answer, template);
    if (issues.includes("not-held")) {
        if (!template.optional) {
            fields.add("need");
            if (answer.need === true) fields.add("size");
        }
        return fields;
    }
    // They have it: what the record is missing, then each issue's own fields.
    if (hasVariants && (held.problems.includes("variant") || issues.includes("details")))
        fields.add("variantId");
    if (held.problems.includes("serial") || issues.includes("serial")) fields.add("serial");
    if (issues.includes("replace")) {
        fields.add("sameSize");
        if (answer.sameSize === false) fields.add("size");
    }
    return fields;
}

/** The visible fields still to fill in, each with what to tell whoever is filling in the form. */
export function answerErrorsNext(
    row: I3AuditRow,
    template: I3AuditTemplate,
    voice: I3AuditVoice = "member",
): Partial<Record<I3AuditRowField, string>> {
    const they = voice === "member" ? "you" : "they";
    const their = voice === "member" ? "your" : "their";
    const visible = visibleFieldsNext(row, template);
    const { answer } = row;
    const errors: Partial<Record<I3AuditRowField, string>> = {};
    if (row.kind === "held") {
        if (row.answer.check === null) errors.check = "Please answer this one.";
        if (visible.has("issues") && issuesOf(row.answer, template).length === 0)
            errors.issues = "Please say what's not right.";
        if (visible.has("sameSize") && row.answer.sameSize === null)
            errors.sameSize = "Same size, or a different one?";
    } else if (row.answer.has === null) errors.has = "Please answer this one.";
    if (visible.has("variantId") && answer.variantId === "")
        errors.variantId = `Please pick which one ${they} have.`;
    if (visible.has("serial") && answer.serial.trim() === "")
        errors.serial = "Please add the serial number.";
    if (visible.has("need") && answer.need === null) errors.need = `Do ${they} need one?`;
    if (visible.has("size") && !template.sizeOptional && answer.size.trim() === "")
        errors.size = `Please give ${their} size.`;
    return errors;
}

/**
 * Whether they have it: null while unanswered. A held item is had unless it's "I don't have it";
 * a missing row says so itself.
 */
export function holds(row: I3AuditRow, template: I3AuditTemplate): "yes" | "no" | "unsure" | null {
    if (row.kind === "missing") return row.answer.has;
    if (row.answer.check === null) return null;
    return issuesOf(row.answer, template).includes("not-held") ? "no" : "yes";
}

/** Why a row asks for a new one, or null when it doesn't (decision 6). */
export function needReason(
    row: I3AuditRow,
    template: I3AuditTemplate,
): "Replacement" | "Has none" | null {
    if (row.kind === "held" && issuesOf(row.answer, template).includes("replace"))
        return "Replacement";
    const visible = visibleFieldsNext(row, template);
    return visible.has("need") && row.answer.need === true ? "Has none" : null;
}

/** Whether a row asks for a new one: a replacement, or a need after "I don't have it/one". */
export function wantsOneNext(row: I3AuditRow, template: I3AuditTemplate): boolean {
    return needReason(row, template) !== null;
}

/**
 * The size a row's need is for, or null when it needs nothing (decision 5). A replacement in the
 * same size takes the size of the variant they have: the one they answered when they were asked,
 * else the record's. With no size there, it reads "Same as" that variant, or the held description.
 * Any other need reads its typed size, or `NO_SIZE` when blank.
 */
export function needSize(row: I3AuditRow, template: I3AuditTemplate): string | null {
    if (!wantsOneNext(row, template)) return null;
    const visible = visibleFieldsNext(row, template);
    if (row.kind === "held" && visible.has("sameSize") && row.answer.sameSize === true) {
        const { held, answer } = row;
        if (visible.has("variantId") && answer.variantId !== "") {
            const variant = template.variants.find(({ id }) => id === answer.variantId);
            if (variant?.size) return variant.size;
            const label =
                variant?.label ?? (answer.variantId === OTHER_VARIANT ? "Other" : answer.variantId);
            return `Same as ${label}`;
        }
        const variant = template.variants.find(({ id }) => id === held.variantId);
        return variant?.size || `Same as ${held.description}`;
    }
    const size = visible.has("size") ? row.answer.size.trim() : "";
    return size || NO_SIZE;
}

/**
 * The answer with every field its row doesn't ask cleared (decision 8), for submit: a stored field
 * then always means asked and answered. Drafts keep hidden fields while the member edits.
 */
export function clearHiddenFields(
    row: I3AuditHeldRow,
    template: I3AuditTemplate,
): I3AuditHeldAnswerData;
export function clearHiddenFields(
    row: I3AuditMissingRow,
    template: I3AuditTemplate,
): I3AuditMissingAnswerData;
export function clearHiddenFields(
    row: I3AuditRow,
    template: I3AuditTemplate,
): I3AuditHeldAnswerData | I3AuditMissingAnswerData {
    const visible = visibleFieldsNext(row, template);
    const { answer } = row;
    const shared = {
        serial: visible.has("serial") ? answer.serial : "",
        variantId: visible.has("variantId") ? answer.variantId : "",
        need: visible.has("need") ? answer.need : null,
        size: visible.has("size") ? answer.size : "",
        notes: answer.notes,
    };
    if (row.kind === "missing") return { ...shared, has: row.answer.has };
    return {
        ...shared,
        check: row.answer.check,
        issues: issuesOf(row.answer, template),
        sameSize: visible.has("sameSize") ? row.answer.sameSize : null,
    };
}
