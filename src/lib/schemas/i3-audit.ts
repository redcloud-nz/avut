/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type {
    I3AuditDeliveryStatus as I3AuditDeliveryStatusRecord,
    I3Auditor as I3AuditorRecord,
} from "@/generated/prisma/client";

import { nanoId16 } from "../id";
import { zodNanoId16 } from "../validation";

import { I3BundleId } from "./i3-bundle";
import { TeamId } from "./team";

// IDs

export const I3AuditId = {
    schema: zodNanoId16("I3AuditId expected").brand<"I3AuditId">(),

    create: (): I3AuditId => I3AuditId.schema.parse(nanoId16()),
} as const;

export type I3AuditId = string & z.BRAND<"I3AuditId">;

export const I3AuditCampaignId = {
    schema: zodNanoId16("I3AuditCampaignId expected").brand<"I3AuditCampaignId">(),

    create: (): I3AuditCampaignId => I3AuditCampaignId.schema.parse(nanoId16()),
} as const;

export type I3AuditCampaignId = string & z.BRAND<"I3AuditCampaignId">;

export const I3AuditRequestId = {
    schema: zodNanoId16("I3AuditRequestId expected").brand<"I3AuditRequestId">(),

    create: (): I3AuditRequestId => I3AuditRequestId.schema.parse(nanoId16()),
} as const;

export type I3AuditRequestId = string & z.BRAND<"I3AuditRequestId">;

/** An audit, named by its member. */
export const I3AuditRef = {
    schema: z.object({ id: I3AuditId.schema, memberName: z.string() }),
} as const;

export type I3AuditRef = z.infer<typeof I3AuditRef.schema>;

export const I3AuditCampaignRef = {
    schema: z.object({ id: I3AuditCampaignId.schema, name: z.string() }),
} as const;

export type I3AuditCampaignRef = z.infer<typeof I3AuditCampaignRef.schema>;

/** Who fills in an audit: the D4H member themselves, or an equipment officer. */
export const I3Auditor = z.enum(["Member", "Officer"]) satisfies z.ZodType<I3AuditorRecord>;

export type I3Auditor = z.infer<typeof I3Auditor>;

/**
 * How a request's last send went. `Unsent`: added (or re-added) and not sent a link since, or in an
 * `Officer` campaign, which emails no one. `Pending`: link written, send not confirmed. `NoEmail`:
 * D4H had no email for the member when they were added or last sent to.
 */
export const I3AuditDeliveryStatus = z.enum([
    "Unsent",
    "Pending",
    "Sent",
    "Failed",
    "NoEmail",
]) satisfies z.ZodType<I3AuditDeliveryStatusRecord>;

export type I3AuditDeliveryStatus = z.infer<typeof I3AuditDeliveryStatus>;

/**
 * A request's one status, merging its delivery and its progress, in precedence order: the first
 * that applies wins (`statusOf` in `src/server/services/i3-audit-campaigns.ts`). `Editing`:
 * submitted, then reopened. `WithOfficer`: an officer holds the form, never submitted. `Sent`
 * includes `Pending`; `Unsent` is a member not sent their link yet, or one no officer has started on
 * in an `Officer` campaign.
 */
export const I3AuditRequestStatus = z.enum([
    "Withdrawn",
    "Submitted",
    "Editing",
    "WithOfficer",
    "Opened",
    "Failed",
    "NoEmail",
    "Sent",
    "Unsent",
]);

export type I3AuditRequestStatus = z.infer<typeof I3AuditRequestStatus>;

/** The longest name an audit campaign may be given. */
export const I3_AUDIT_CAMPAIGN_NAME_MAX = 100;

/** How long an I3 audit link works, from its send (or resend). */
export const I3_AUDIT_TOKEN_DAYS = 14;

/** The most members one audit campaign may be sent to. */
export const I3_AUDIT_RECIPIENTS_MAX = 200;

/** An I3 audit email's link token. Anything that isn't one simply resolves to `not-found`. */
export const i3AuditTokenSchema = z.string().min(1).max(200);

// Limits on what a member's answer may hold, so a public save can't store an unbounded blob.

/** The longest id or record key: template, variant and D4H item ids, and the choice keywords. */
const ID_MAX = 100;
/** The most held items or bundle templates one answer may cover. */
export const I3_AUDIT_ANSWERS_MAX = 300;
/** The most extra rows one answer may add. */
export const I3_AUDIT_EXTRAS_MAX = 50;
export const I3_AUDIT_SERIAL_MAX = 100;
export const I3_AUDIT_SIZE_MAX = 50;
export const I3_AUDIT_ITEM_MAX = 200;
export const I3_AUDIT_NOTES_MAX = 1000;
export const I3_AUDIT_COMMENTS_MAX = 4000;

const idSchema = z.string().max(ID_MAX);

/** A record keyed by id, with at most `max` entries. */
function cappedRecord<T extends z.ZodType>(value: T, max: number) {
    return z
        .record(idSchema, value)
        .refine((record) => Object.keys(record).length <= max, `At most ${max} entries.`);
}

// Snapshots: a campaign's templates at create, a member's held items when they're added

/** A brand/model a template allows: one of its I3 variants. */
export const I3AuditVariant = z.object({
    id: z.string(),
    label: z.string(),
    /** The variant's size, when it has one. */
    size: z.string().nullable(),
});

export type I3AuditVariant = z.infer<typeof I3AuditVariant>;

/** A bundle line: an I3 template. */
export const I3AuditTemplate = z.object({
    id: z.string(),
    category: z.string(),
    name: z.string(),
    /** Empty when the template doesn't restrict brand/model. */
    variants: z.array(I3AuditVariant),
    /** Whether an item of this template must have a serial number. */
    requireSN: z.boolean(),
    /** The member may leave the size blank: the template's variants record no sizes. */
    sizeOptional: z.boolean().optional(),
    /** The sizes to pick from for a new one: its offered variants' sizes. Free text when empty. */
    sizeOptions: z.array(z.string()),
    /** Shown in a free-text size field, e.g. "EU size". */
    sizeHint: z.string().optional(),
});

export type I3AuditTemplate = z.infer<typeof I3AuditTemplate>;

/** What a held item's D4H record is missing, which the member is asked to fill in. */
export const I3AuditProblem = z.enum(["serial", "variant"]);

export type I3AuditProblem = z.infer<typeof I3AuditProblem>;

/** An item D4H records as issued to the member. */
export const I3AuditHeldItem = z.object({
    /** The D4H item id. */
    id: z.string(),
    templateId: z.string(),
    /** Brand and model, or the D4H ref for keys and cards. */
    description: z.string(),
    serial: z.string().nullable(),
    /** The variant the record matches, when it matches one. */
    variantId: z.string().nullable(),
    problems: z.array(I3AuditProblem),
});

export type I3AuditHeldItem = z.infer<typeof I3AuditHeldItem>;

// The member's answer: a `FormInstance`'s `formData`, and an `I3Audit`'s `answers`

/**
 * The member's answer for one held item or one missing template. `has` is Yes, No, Not sure, or
 * not yet answered. Not sure asks nothing more, and is neither a need nor a held item. The demo's
 * "Using my own" isn't offered (decision 4), so a save carrying it is refused.
 */
export const I3AuditAnswerData = z.object({
    has: z.enum(["yes", "no", "unsure"]).nullable(),
    /** has = yes: the serial, when the record lacks one (or none is recorded). */
    serial: z.string().max(I3_AUDIT_SERIAL_MAX),
    /** has = yes: the variant they hold, when the record doesn't say (or none is recorded). */
    variantId: idSchema,
    /** has = yes: they asked for a replacement. */
    replace: z.boolean(),
    /** replace: the same variant again, or a different one. */
    replaceWith: z.enum(["same", "different"]).nullable(),
    /** The variant they want (replace = different, or has = no), or `NOT_NEEDED` when has = no. */
    wantVariantId: idSchema,
    /** The size of the one they want. */
    size: z.string().max(I3_AUDIT_SIZE_MAX),
    notes: z.string().max(I3_AUDIT_NOTES_MAX),
});

export type I3AuditAnswerData = z.infer<typeof I3AuditAnswerData>;

/**
 * What's not right with a held item. `not-held`: they don't have it. `details`: it's a different
 * model or size (offered only when the template has variants). `serial`: the serial is different.
 * `replace`: it needs replacing.
 */
export const I3AuditIssue = z.enum(["not-held", "details", "serial", "replace"]);

export type I3AuditIssue = z.infer<typeof I3AuditIssue>;

/** A held item's issues: no duplicates, and "I don't have it" excludes the others. */
const issuesSchema = z
    .array(I3AuditIssue)
    .max(I3AuditIssue.options.length)
    .refine((issues) => new Set(issues).size === issues.length, "An issue is listed twice.")
    .refine(
        (issues) => !issues.includes("not-held") || issues.length === 1,
        '"I don\'t have it" goes alone.',
    );

/**
 * The answer for an item D4H records as issued to the member: Correct, or Something's not right
 * with its issues. A field means something only when `visibleFields` lists it; submit clears the
 * rest.
 */
export const I3AuditHeldAnswerData = z.object({
    check: z.enum(["correct", "not-right"]).nullable(),
    /** check = not-right: what's not right. */
    issues: issuesSchema,
    /** The serial the record lacks, or the different serial (`serial` issue). */
    serial: z.string().max(I3_AUDIT_SERIAL_MAX),
    /** The variant the record lacks, or the different one (`details` issue), or `other`. */
    variantId: idSchema,
    /** `not-held`: whether they need one. */
    need: z.boolean().nullable(),
    /** `replace`: the same size again, or a different one. */
    sameSize: z.boolean().nullable(),
    /** The size wanted: a need, or a replacement in a different size. */
    size: z.string().max(I3_AUDIT_SIZE_MAX),
    notes: z.string().max(I3_AUDIT_NOTES_MAX),
});

export type I3AuditHeldAnswerData = z.infer<typeof I3AuditHeldAnswerData>;

/**
 * The answer for a bundle template D4H records nothing of: I have one, I don't have one, or Not
 * sure. A field means something only when `visibleFields` lists it; submit clears the rest.
 */
export const I3AuditMissingAnswerData = z.object({
    has: z.enum(["yes", "no", "unsure"]).nullable(),
    /** has = yes: its serial, when the template requires one. */
    serial: z.string().max(I3_AUDIT_SERIAL_MAX),
    /** has = yes: which one they have (`other`, or `any` for a template with no variants). */
    variantId: idSchema,
    /** has = no: whether they need one. */
    need: z.boolean().nullable(),
    /** need: the size wanted. */
    size: z.string().max(I3_AUDIT_SIZE_MAX),
    notes: z.string().max(I3_AUDIT_NOTES_MAX),
});

export type I3AuditMissingAnswerData = z.infer<typeof I3AuditMissingAnswerData>;

/** Something the member has or needs that isn't on the list. */
export const I3AuditExtraItem = z.object({
    id: idSchema,
    item: z.string().max(I3_AUDIT_ITEM_MAX),
    kind: z.enum(["have", "need"]).nullable(),
    size: z.string().max(I3_AUDIT_SIZE_MAX),
    notes: z.string().max(I3_AUDIT_NOTES_MAX),
});

export type I3AuditExtraItem = z.infer<typeof I3AuditExtraItem>;

/** A member's whole answer, as saved and submitted. */
export const I3AuditResponseData = z.object({
    /** Keyed by held item id (the D4H item id). */
    held: cappedRecord(I3AuditAnswerData, I3_AUDIT_ANSWERS_MAX),
    /** Keyed by template id, for the bundle's templates D4H records nothing of. */
    missing: cappedRecord(I3AuditAnswerData, I3_AUDIT_ANSWERS_MAX),
    extras: z.array(I3AuditExtraItem).max(I3_AUDIT_EXTRAS_MAX),
    comments: z.string().max(I3_AUDIT_COMMENTS_MAX),
});

export type I3AuditResponseData = z.infer<typeof I3AuditResponseData>;

// Which answers an officer's form is based on

/** One working copy of a form's answers, in a browser tab. Not a record, so not branded. */
export const I3AuditSessionId = {
    schema: zodNanoId16("I3AuditSessionId expected"),

    create: (): string => nanoId16(),
} as const;

/**
 * One save from an officer's form. A session numbers its saves in the order it sends them, and each
 * has every edit the ones before it had.
 */
export const I3AuditSave = z.object({
    sessionId: I3AuditSessionId.schema,
    number: z.number().int().positive(),
});

export type I3AuditSave = z.infer<typeof I3AuditSave>;

/** Which version of a form's answers these are. */
export const I3AuditAnswersVersion = z.object({
    /** When the server last wrote the form (`FormInstance.updatedAt`). */
    savedAt: z.date(),
    /** The save the answers came from. Null if they didn't come from an officer's form. */
    save: I3AuditSave.nullable(),
});

export type I3AuditAnswersVersion = z.infer<typeof I3AuditAnswersVersion>;

/**
 * The version of answers an officer's form has sent: the save itself, and `savedAt` of the version
 * the form started from. The server answers with its own `savedAt`.
 */
export const I3AuditSaveVersion = I3AuditAnswersVersion.extend({ save: I3AuditSave });

export type I3AuditSaveVersion = z.infer<typeof I3AuditSaveVersion>;

/**
 * A standalone audit's `FormInstance.formData`: what the member is asked, snapshotted when the
 * officer starts it, beside the answers. A save replaces only the answers.
 */
export const I3AuditDraftData = z.object({
    teamId: TeamId.schema,
    d4hTeamId: z.number().int(),
    d4hTeamName: z.string(),
    d4hMemberId: z.number().int(),
    memberName: z.string(),
    bundleId: I3BundleId.schema,
    templates: z.array(I3AuditTemplate),
    heldItems: z.array(I3AuditHeldItem),
    answers: I3AuditResponseData,
});

export type I3AuditDraftData = z.infer<typeof I3AuditDraftData>;
