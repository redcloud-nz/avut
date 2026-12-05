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
 *
 * A standalone audit has no campaign: its draft is a form instance of its own, which only the
 * officer who started it sees.
 *
 * An officer can have the same form open in two places. A save or submit from one that's out of date
 * is refused (`basedOnCurrent`).
 */

import "server-only";

import * as z from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { I3StandaloneAuditForm } from "@/lib/forms";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import {
    I3AuditCampaignId,
    I3AuditDraftData,
    I3AuditHeldItem,
    I3AuditId,
    I3AuditResponseData,
    I3AuditSave,
    I3AuditTemplate,
    type I3AuditAnswersVersion,
    type I3Auditor,
    type I3AuditRequestId,
    type I3AuditSaveVersion,
} from "@/lib/schemas/i3-audit";
import { I3BundleRef, type I3BundleId } from "@/lib/schemas/i3-bundle";
import { TeamId } from "@/lib/schemas/team";
import { UserRef, type UserId } from "@/lib/schemas/user";
import type { RecordStatus } from "@/lib/validation";
import { isPrismaRecordNotFound } from "@/server/prisma-errors";

import { lockCampaign, requireActive, requireLinkedTeam } from "./i3-audit-campaigns";
import {
    readTeamRecipients,
    snapshotCampaignMembers,
    snapshotTemplates,
} from "./i3-audit-snapshot";
import { checkI3AuditResponse, i3AuditSubmitWrites } from "./i3-audit-submit";
import { hasLiveLink } from "./i3-audits";
import type { OrgServiceContext } from "./service-context";

// Versions of a form's answers

/** The save a form's answers came from, kept in its `formData` beside them. */
const StoredSave = z.object({ save: I3AuditSave.optional() });

const versionOf = (form: {
    formData: Prisma.JsonValue;
    updatedAt: Date;
}): I3AuditAnswersVersion => ({
    savedAt: form.updatedAt,
    save: StoredSave.parse(form.formData).save ?? null,
});

/**
 * Guards a write on the form not having changed since the version it's based on, except by earlier
 * saves from the same session. Those can still be on their way when this one is sent, or have landed
 * with the response lost, so checking `updatedAt` alone would refuse a form its own saves.
 */
const basedOnCurrent = ({ savedAt, save }: I3AuditSaveVersion) => ({
    OR: [
        { updatedAt: savedAt },
        {
            AND: [
                { formData: { path: ["save", "sessionId"], equals: save.sessionId } },
                { formData: { path: ["save", "number"], lt: save.number } },
            ],
        },
    ],
});

const outOfDate = () => new ConflictError("This audit was changed somewhere else.");

/**
 * Save answers to the form `where` finds, if they're based on its current version. A save overtaken
 * by a later one from the same session succeeds without writing.
 *
 * @returns the saved answers' version.
 * @throws ConflictError if the form has changed since.
 * @throws `notFound()` if `where` finds nothing.
 */
async function saveFormData(
    ctx: OrgServiceContext,
    {
        where,
        formData,
        version,
        notFound,
    }: {
        where: Prisma.FormInstanceWhereInput;
        formData: I3AuditResponseData | I3AuditDraftData;
        version: I3AuditSaveVersion;
        notFound: () => Error;
    },
): Promise<I3AuditSaveVersion> {
    const { save } = version;
    const savedAt = new Date();
    const { count } = await ctx.prisma.formInstance.updateMany({
        where: { ...where, ...basedOnCurrent(version) },
        data: { formData: { ...formData, save }, updatedAt: savedAt },
    });
    if (count > 0) return { savedAt, save };

    const form = await ctx.prisma.formInstance.findFirst({
        where,
        select: { formData: true, updatedAt: true },
    });
    if (!form) throw notFound();
    const current = versionOf(form);
    if (current.save?.sessionId !== save.sessionId) throw outOfDate();
    return { savedAt: current.savedAt, save };
}

// A campaign member's form

/** A campaign member's form, as an officer sees it. Never carries the token hash. */
export type I3AuditRequestForm = {
    campaign: {
        id: I3AuditCampaignId;
        name: string;
        status: RecordStatus;
        auditor: I3Auditor;
        /**
         * No longer written or checked (decision 1 of `docs/plans/2026-12-05-i3-campaign-no-draft.md`);
         * goes with task 7 of that plan.
         */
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
    version: I3AuditAnswersVersion;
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
                    updatedAt: true,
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
        version: versionOf(formInstance),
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
 * the caller already holds the Draft: then nothing changes. Any member's form can be taken while the
 * campaign is Active, whether or not they were sent theirs (decision 4 of
 * `docs/plans/2026-12-05-i3-campaign-no-draft.md`).
 *
 * @param expectedHolderId The officer the caller was told has the form, or null for nobody. Leave it
 * out to take the form from whoever has it.
 * @returns the form, as `getRequestForm` does.
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ValidationError if the campaign isn't Active, or the member is withdrawn or has submitted
 * their own audit.
 * @throws ConflictError if the campaign was archived or deleted since it was read, or an officer
 * other than `expectedHolderId` has the form.
 */
export async function claimRequest(
    ctx: OrgServiceContext,
    requestId: I3AuditRequestId,
    expectedHolderId?: UserId | null,
): Promise<I3AuditRequestForm> {
    const { campaign, memberName } = await getRequestForm(ctx, requestId);
    requireActive(campaign);

    return ctx.prisma.$transaction(async (tx) => {
        // A submit locks the campaign too, so one that ran meanwhile is seen here.
        await lockCampaign(ctx, tx, campaign);
        const before = await getRequestForm(ctx, requestId, tx);
        if (before.audit?.auditor === "Member") {
            throw new ValidationError(
                `${memberName} has submitted their own audit, so it can't be taken over.`,
            );
        }
        const holder = before.formStatus === "Draft" ? before.officer : null;
        if (
            holder &&
            holder.id !== ctx.userId &&
            expectedHolderId !== undefined &&
            holder.id !== expectedHolderId
        ) {
            throw new ConflictError(`${holder.name} is filling in ${memberName}'s audit.`);
        }

        const { count } = await tx.i3AuditRequest.updateMany({
            where: { id: requestId, organizationId: ctx.organizationId, withdrawnAt: null },
            data: { tokenHash: null, expiresAt: null },
        });
        if (count === 0) throw new ValidationError(`${memberName} has been withdrawn.`);
        if (holder?.id === ctx.userId) return before;

        const change =
            before.audit && !holder
                ? "reopened"
                : holder || before.hasLiveLink
                  ? "taken over"
                  : "started";
        await tx.formInstance.updateMany({
            where: { i3AuditRequest: { id: requestId } },
            data: { userId: ctx.userId, formStatus: "Draft" },
        });
        await ctx.logEvent(
            {
                action: "Update",
                objectType: "I3AuditRequest",
                objectId: requestId,
                description: `Audit for ${memberName} ${change}`,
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

/** Finds a member's form only while the caller can write it. */
const heldForm = (ctx: OrgServiceContext, formInstanceId: string) => ({
    id: formInstanceId,
    userId: ctx.userId,
    formStatus: "Draft",
    i3AuditRequest: { withdrawnAt: null, campaign: { status: "Active" as const } },
});

/**
 * Save the answers of a form the caller holds. Not logged.
 *
 * @returns the saved answers' version.
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ConflictError if the form isn't a Draft the caller holds, the member is withdrawn, the
 * campaign isn't Active, or the form has changed since the version the answers are based on.
 */
export async function saveRequestForm(
    ctx: OrgServiceContext,
    {
        requestId,
        formData,
        version,
    }: {
        requestId: I3AuditRequestId;
        formData: I3AuditResponseData;
        version: I3AuditSaveVersion;
    },
): Promise<I3AuditSaveVersion> {
    const request = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: { formInstanceId: true },
    });
    if (!request) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);

    return saveFormData(ctx, {
        where: heldForm(ctx, request.formInstanceId),
        formData,
        version,
        notFound: formNotHeld,
    });
}

/**
 * Submit a form the caller holds (`i3AuditSubmitWrites`): its answers become the member's audit,
 * recorded by the caller, or update the one an officer submitted before. Logged against the audit.
 *
 * @throws NotFoundError if the request isn't in the organization.
 * @throws ConflictError if the form isn't a Draft the caller holds, the member is withdrawn, the
 * campaign isn't Active, or the form has changed since the version the answers are based on.
 * @throws ValidationError if the answers leave something the form asks unanswered, or pick a
 * variant the template doesn't offer.
 */
export async function submitRequestForm(
    ctx: OrgServiceContext,
    {
        requestId,
        formData,
        version,
    }: {
        requestId: I3AuditRequestId;
        formData: I3AuditResponseData;
        version: I3AuditSaveVersion;
    },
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
        guards: {
            formInstance: { userId: ctx.userId, ...basedOnCurrent(version) },
            request: {},
        },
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
        .catch(async (error: unknown) => {
            if (!isPrismaRecordNotFound(error)) throw error;
            // The answers are out of date, or a claim, a withdraw, an archive, a delete or another
            // submit landed since the read.
            const held = await ctx.prisma.formInstance.count({
                where: heldForm(ctx, request.formInstanceId),
            });
            throw held > 0 ? outOfDate() : formNotHeld();
        });
    return {
        auditId: I3AuditId.schema.parse(auditId),
        campaignId: I3AuditCampaignId.schema.parse(request.campaignId),
    };
}

// Standalone audits

/** One of the caller's standalone audits not yet submitted, as a list shows it. */
export type I3AuditDraftSummary = {
    id: FormInstanceId;
    memberName: string;
    team: { id: TeamId; name: string };
    /** Null once the bundle is purged. */
    bundle: I3BundleRef | null;
    /** When it was started. */
    createdAt: Date;
};

/** A standalone audit not yet submitted: what the member is asked, and the answers so far. */
export type I3AuditDraft = I3AuditDraftSummary & {
    d4hTeamName: string;
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    answers: I3AuditResponseData;
    version: I3AuditAnswersVersion;
};

/** The caller's own drafts. Nobody else sees them, and a submitted one is no longer one. */
const ownDrafts = (ctx: OrgServiceContext) => ({
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    formKey: I3StandaloneAuditForm.formKey,
    formStatus: "Draft",
});

const draftNotFound = () =>
    new NotFoundError("This draft audit wasn't found: it may have been submitted or discarded.");

/** The caller's drafts (or the one given), newest first, leaving out any whose team is gone. */
async function loadDrafts(ctx: OrgServiceContext, id?: FormInstanceId) {
    const records = await ctx.prisma.formInstance.findMany({
        where: { ...ownDrafts(ctx), id },
        select: { id: true, formData: true, createdAt: true, updatedAt: true },
        orderBy: { createdAt: "desc" },
    });
    const drafts = records.map((record) => ({
        id: FormInstanceId.schema.parse(record.id),
        createdAt: record.createdAt,
        data: I3AuditDraftData.parse(record.formData),
        version: versionOf(record),
    }));
    const [teams, bundles] = await Promise.all([
        ctx.prisma.team.findMany({
            where: {
                organizationId: ctx.organizationId,
                id: { in: drafts.map(({ data }) => data.teamId) },
            },
            select: { id: true, name: true },
        }),
        ctx.prisma.i3Bundle.findMany({
            where: {
                organizationId: ctx.organizationId,
                id: { in: drafts.map(({ data }) => data.bundleId) },
            },
            select: { id: true, name: true },
        }),
    ]);
    return drafts.flatMap((draft) => {
        const team = teams.find((candidate) => candidate.id === draft.data.teamId);
        if (!team) return [];
        const bundle = bundles.find((candidate) => candidate.id === draft.data.bundleId);
        return [
            {
                ...draft,
                team: { id: draft.data.teamId, name: team.name },
                bundle: bundle ? I3BundleRef.schema.parse(bundle) : null,
            },
        ];
    });
}

/**
 * The caller's standalone audits not yet submitted, newest first. With a `teamId`, only that
 * team's.
 */
export async function listDrafts(
    ctx: OrgServiceContext,
    teamId?: TeamId,
): Promise<I3AuditDraftSummary[]> {
    const drafts = await loadDrafts(ctx);
    return drafts
        .filter(({ team }) => teamId === undefined || team.id === teamId)
        .map(({ data, ...draft }) => ({ ...draft, memberName: data.memberName }));
}

/**
 * One of the caller's standalone audits not yet submitted.
 *
 * @throws NotFoundError if it isn't a draft of the caller's in the organization.
 */
export async function requireDraftById(
    ctx: OrgServiceContext,
    id: FormInstanceId,
): Promise<I3AuditDraft> {
    const [draft] = await loadDrafts(ctx, id);
    if (!draft) throw draftNotFound();
    const { data, ...summary } = draft;
    return {
        ...summary,
        memberName: data.memberName,
        d4hTeamName: data.d4hTeamName,
        templates: data.templates,
        heldItems: data.heldItems,
        answers: data.answers,
    };
}

/**
 * Start a standalone audit of one D4H member against a bundle, snapshotting what they're asked and
 * the items D4H records as issued to them. If the caller already has a draft for the same team,
 * member and bundle, that one is returned as it stands. Not logged: only the submit is.
 *
 * @throws NotFoundError if the team or the bundle isn't in the organization, or the token doesn't
 * reach the team's D4H team.
 * @throws ValidationError if the team isn't Active or has no D4H link, the bundle is Deleted or has
 * nothing to check for the team, or the member isn't in the D4H team.
 */
export async function startDraft(
    ctx: OrgServiceContext,
    {
        accessToken,
        teamId,
        bundleId,
        d4hMemberId,
    }: {
        accessToken: D4HAccessToken_ServerOnly;
        teamId: TeamId;
        bundleId: I3BundleId;
        d4hMemberId: number;
    },
): Promise<{ formInstanceId: FormInstanceId }> {
    const findOpenDraft = async (client: Prisma.TransactionClient) => {
        const draft = await client.formInstance.findFirst({
            where: {
                ...ownDrafts(ctx),
                AND: [
                    { formData: { path: ["teamId"], equals: teamId } },
                    { formData: { path: ["bundleId"], equals: bundleId } },
                    { formData: { path: ["d4hMemberId"], equals: d4hMemberId } },
                ],
            },
            select: { id: true },
        });
        return draft && { formInstanceId: FormInstanceId.schema.parse(draft.id) };
    };
    const open = await findOpenDraft(ctx.prisma);
    if (open) return open;

    const { name, d4hTeamId, d4hTeamName } = await requireLinkedTeam(ctx, teamId);
    const [{ bundle, templates }, recipients] = await Promise.all([
        snapshotTemplates(ctx, { accessToken, bundleId, d4hTeamId }),
        readTeamRecipients(accessToken, d4hTeamId),
    ]);
    if (templates.length === 0) {
        throw new ValidationError(`${bundle.name} has nothing to check for ${name}.`);
    }
    const isMember = (recipient: { id: number }) => recipient.id === d4hMemberId;
    const member =
        recipients.find(isMember) ??
        // Perhaps only just added in D4H, so not in the cached list.
        (await readTeamRecipients(accessToken, d4hTeamId, { fresh: true })).find(isMember);
    if (!member) {
        throw new ValidationError(
            `D4H member ${d4hMemberId} isn't in ${d4hTeamName}. Refresh and try again.`,
        );
    }
    const { members } = await snapshotCampaignMembers(ctx, {
        accessToken,
        d4hTeamId,
        templates,
        members: [member],
    });
    const [{ heldItems, response }] = members;

    const formData: I3AuditDraftData = {
        teamId,
        d4hTeamId,
        d4hTeamName,
        d4hMemberId,
        memberName: member.name,
        bundleId,
        templates,
        heldItems,
        answers: response,
    };
    const lockKey = ["i3-audit-draft", ctx.userId, teamId, d4hMemberId, bundleId].join(":");
    return ctx.prisma.$transaction(async (tx) => {
        // One start at a time, so a second one finds the first one's draft.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
        const openNow = await findOpenDraft(tx);
        if (openNow) return openNow;

        const formInstanceId = FormInstanceId.create();
        await tx.formInstance.create({
            data: { ...ownDrafts(ctx), id: formInstanceId, formData },
        });
        return { formInstanceId };
    });
}

/**
 * Save the answers of one of the caller's drafts, keeping its snapshot. Not logged.
 *
 * @returns the saved answers' version.
 * @throws NotFoundError if it isn't a draft of the caller's in the organization.
 * @throws ConflictError if it has changed since the version the answers are based on.
 */
export async function saveDraft(
    ctx: OrgServiceContext,
    {
        formInstanceId,
        answers,
        version,
    }: {
        formInstanceId: FormInstanceId;
        answers: I3AuditResponseData;
        version: I3AuditSaveVersion;
    },
): Promise<I3AuditSaveVersion> {
    const where = { ...ownDrafts(ctx), id: formInstanceId };
    const draft = await ctx.prisma.formInstance.findFirst({ where, select: { formData: true } });
    if (!draft) throw draftNotFound();

    // Nothing changes the snapshot once it's written, so writing back the one just read is safe.
    const formData: I3AuditDraftData = { ...I3AuditDraftData.parse(draft.formData), answers };
    return saveFormData(ctx, { where, formData, version, notFound: draftNotFound });
}

/**
 * Submit one of the caller's drafts: its answers become an `I3Audit` with no campaign, recorded by
 * the caller, which nothing can change afterwards. Logged against the audit.
 *
 * @throws NotFoundError if it isn't a draft of the caller's in the organization, or its team is
 * gone.
 * @throws ConflictError if it has changed since the version the answers are based on.
 * @throws ValidationError if the answers leave something the form asks unanswered, or pick a
 * variant the template doesn't offer.
 */
export async function submitDraft(
    ctx: OrgServiceContext,
    {
        formInstanceId,
        answers: submitted,
        version,
    }: {
        formInstanceId: FormInstanceId;
        answers: I3AuditResponseData;
        version: I3AuditSaveVersion;
    },
): Promise<{ auditId: I3AuditId }> {
    const [draft] = await loadDrafts(ctx, formInstanceId);
    if (!draft) throw draftNotFound();
    const { data, team, bundle } = draft;
    const { d4hTeamId, d4hTeamName, d4hMemberId, memberName, templates, heldItems } = data;

    const answers = checkI3AuditResponse(submitted, templates, heldItems);
    const formData: I3AuditDraftData = { ...data, answers };
    const where = { ...ownDrafts(ctx), id: formInstanceId };
    const auditId = I3AuditId.create();
    await ctx.prisma
        .$transaction([
            ctx.prisma.formInstance.update({
                where: { ...where, ...basedOnCurrent(version) },
                data: { formData, formStatus: "Submitted" },
            }),
            ctx.prisma.i3Audit.create({
                data: {
                    id: auditId,
                    organizationId: ctx.organizationId,
                    teamId: team.id,
                    d4hTeamId,
                    d4hTeamName,
                    d4hMemberId,
                    memberName,
                    bundleId: bundle?.id ?? null,
                    templates,
                    heldItems,
                    answers,
                    auditor: "Officer",
                    recordedById: ctx.userId,
                    submittedAt: new Date(),
                    formInstanceId,
                },
            }),
            ctx.logEvent({
                action: "Create",
                objectType: "I3Audit",
                objectId: auditId,
                description: `Audit submitted for ${memberName} (${d4hTeamName})`,
            }),
        ])
        .catch(async (error: unknown) => {
            if (!isPrismaRecordNotFound(error)) throw error;
            // The answers are out of date, or it was submitted or discarded since the read.
            const drafts = await ctx.prisma.formInstance.count({ where });
            throw drafts > 0 ? outOfDate() : draftNotFound();
        });
    return { auditId };
}

/**
 * Delete one of the caller's drafts. Not logged.
 *
 * @throws NotFoundError if it isn't a draft of the caller's in the organization.
 */
export async function discardDraft(ctx: OrgServiceContext, id: FormInstanceId): Promise<void> {
    const { count } = await ctx.prisma.formInstance.deleteMany({
        where: { ...ownDrafts(ctx), id },
    });
    if (count === 0) throw draftNotFound();
}
