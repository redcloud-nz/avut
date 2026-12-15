/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * Submitted I3 audits: reading them, what members need, how their answers differ from D4H, and
 * applying the fixes. See `docs/plans/2026-12-03-i3-audits.md` and
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`.
 */

import "server-only";

import * as z from "zod";

import { hasD4HTeamPermission } from "@/lib/d4h-permissions";
import { diffObject } from "@/lib/diff";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
    diffAnswers,
    type I3AuditApplyResult,
    type I3AuditDifferences,
} from "@/lib/i3-audit-differences";
import {
    buildNeedsReport,
    needsReportCsv,
    type I3AuditNeedsReport,
    type I3AuditNeedsSource,
} from "@/lib/i3-audit-needs";
import { templateFitsTeam, variantFitsTeam } from "@/lib/i3-template-fit";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import type { D4HTaskPayload } from "@/lib/schemas/d4h-task";
import type { D4HWhoami } from "@/lib/schemas/d4h/whoami";
import {
    I3AuditCampaignId,
    I3AuditHeldItem,
    I3AuditId,
    I3AuditRequestId,
    I3AuditResponseData,
    I3AuditTemplate,
    type I3Auditor,
} from "@/lib/schemas/i3-audit";
import { I3BundleRef } from "@/lib/schemas/i3-bundle";
import { LogBatchId } from "@/lib/schemas/log-entry";
import { TeamId } from "@/lib/schemas/team";
import type { RecordStatus } from "@/lib/validation";
import { toD4HCredentialRef } from "@/server/d4h-access-token";
import { fetchD4HWhoami, fetchD4HWhoamiCached } from "@/server/d4h-api/client";
import { createD4HEquipmentItem, patchD4HEquipmentItem } from "@/server/d4h-api/equipment";
import { createLogBatch } from "@/server/log-entry";
import { Messages } from "@/trpc/messages";

import * as D4HTasks from "./d4h-tasks";
import { readTeamRecipients, snapshotCampaignMembers } from "./i3-audit-snapshot";
import * as I3Templates from "./i3-templates";
import { withBatch, type OrgServiceContext } from "./service-context";

// Needs

/**
 * The campaign's stored templates, and the requests the needs report and the differences read
 * (decision 1 of `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`): submitted and not
 * withdrawn, each with its last submitted answer. A reopened form counts with that answer.
 *
 * @throws NotFoundError if the audit campaign isn't in the organization.
 */
async function loadSubmittedAnswers(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<{ templates: I3AuditTemplate[]; requests: I3AuditNeedsSource[] }> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: {
            templates: true,
            requests: {
                where: { audit: { isNot: null }, withdrawnAt: null },
                select: {
                    memberName: true,
                    heldItems: true,
                    audit: { select: { answers: true } },
                },
            },
        },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);

    return {
        templates: z.array(I3AuditTemplate).parse(campaign.templates),
        requests: campaign.requests.flatMap((request) =>
            request.audit === null
                ? []
                : [
                      {
                          memberName: request.memberName,
                          heldItems: z.array(I3AuditHeldItem).parse(request.heldItems),
                          submittedData: I3AuditResponseData.parse(request.audit.answers),
                      },
                  ],
        ),
    };
}

/**
 * What the campaign's members need, from their submitted answers: grouped by template, variant
 * and size, and the needs not on the list.
 *
 * @throws NotFoundError if the audit campaign isn't in the organization.
 */
export async function getNeedsReport(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<I3AuditNeedsReport> {
    return buildNeedsReport(await loadSubmittedAnswers(ctx, campaignId));
}

/**
 * The needs report as CSV, a row per need.
 *
 * @throws NotFoundError if the audit campaign isn't in the organization.
 */
export async function getNeedsReportCsv(
    ctx: OrgServiceContext,
    campaignId: I3AuditCampaignId,
): Promise<string> {
    return needsReportCsv(await loadSubmittedAnswers(ctx, campaignId));
}

// Audits

/** An audit, as its list row shows it. */
export type I3AuditSummary = {
    id: I3AuditId;
    memberName: string;
    team: { id: TeamId; name: string };
    /** Null once the bundle is purged. */
    bundle: I3BundleRef | null;
    /** Null for a standalone audit. */
    campaign: { id: I3AuditCampaignId; name: string; status: RecordStatus } | null;
    submittedAt: Date;
};

/** An audit, with what the member was asked and the answers. */
export type I3AuditDetail = I3AuditSummary & {
    d4hTeamName: string;
    auditor: I3Auditor;
    /** The officer who did it; null for a member's own, or once their account is purged. */
    recordedByName: string | null;
    createdAt: Date;
    updatedAt: Date;
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    answers: I3AuditResponseData;
    /** Whether its fixes can be applied: `applyFixes` refuses it otherwise. */
    canApply: boolean;
    /** The campaign request it answers; null for a standalone audit. */
    requestId: I3AuditRequestId | null;
    /**
     * Who has reopened its form and can still submit it again: the member, or the officer holding
     * it, who is named. Null when no one has.
     */
    editing: { by: I3Auditor; officerName: string | null } | null;
};

const summarySelect = {
    id: true,
    memberName: true,
    submittedAt: true,
    bundle: { select: { id: true, name: true } },
    team: { select: { id: true, name: true } },
    campaign: { select: { id: true, name: true, status: true } },
} as const;

function toAuditSummary(audit: {
    id: string;
    memberName: string;
    submittedAt: Date;
    bundle: { id: string; name: string } | null;
    team: { id: string; name: string };
    campaign: { id: string; name: string; status: RecordStatus } | null;
}): I3AuditSummary {
    const { team, campaign } = audit;
    return {
        id: I3AuditId.schema.parse(audit.id),
        memberName: audit.memberName,
        team: { id: TeamId.schema.parse(team.id), name: team.name },
        bundle: audit.bundle && I3BundleRef.schema.parse(audit.bundle),
        campaign: campaign && { ...campaign, id: I3AuditCampaignId.schema.parse(campaign.id) },
        submittedAt: audit.submittedAt,
    };
}

/**
 * The organization's audits, newest submit first, withdrawn members' included. With a `teamId`,
 * only that team's audits.
 */
export async function listAudits(
    ctx: OrgServiceContext,
    teamId?: TeamId,
): Promise<I3AuditSummary[]> {
    const audits = await ctx.prisma.i3Audit.findMany({
        where: { organizationId: ctx.organizationId, teamId },
        select: summarySelect,
        orderBy: { submittedAt: "desc" },
    });
    return audits.map(toAuditSummary);
}

/**
 * An audit, with what the member was asked and the answers.
 *
 * @throws NotFoundError if the audit isn't in the organization.
 */
export async function requireAuditById(
    ctx: OrgServiceContext,
    auditId: I3AuditId,
): Promise<I3AuditDetail> {
    const audit = await ctx.prisma.i3Audit.findFirst({
        where: { id: auditId, organizationId: ctx.organizationId },
        select: {
            ...summarySelect,
            d4hTeamName: true,
            auditor: true,
            recordedBy: { select: { name: true } },
            createdAt: true,
            updatedAt: true,
            templates: true,
            heldItems: true,
            answers: true,
            request: {
                select: { id: true, withdrawnAt: true, tokenHash: true, expiresAt: true },
            },
            formInstance: { select: { formStatus: true, user: { select: { name: true } } } },
        },
    });
    if (!audit) throw new NotFoundError(`I3Audit(id=${auditId}) not found.`);

    return {
        ...toAuditSummary(audit),
        d4hTeamName: audit.d4hTeamName,
        auditor: audit.auditor,
        recordedByName: audit.recordedBy?.name ?? null,
        createdAt: audit.createdAt,
        updatedAt: audit.updatedAt,
        templates: z.array(I3AuditTemplate).parse(audit.templates),
        heldItems: z.array(I3AuditHeldItem).parse(audit.heldItems),
        answers: I3AuditResponseData.parse(audit.answers),
        canApply: applyRefusal(audit) === null,
        requestId: audit.request && I3AuditRequestId.schema.parse(audit.request.id),
        editing: editingOf(audit),
    };
}

/** Whether a request's emailed link is live, its campaign and any withdraw aside. */
export function hasLiveLink(request: {
    tokenHash: string | null;
    expiresAt: Date | null;
}): boolean {
    return (
        request.tokenHash !== null && request.expiresAt !== null && request.expiresAt > new Date()
    );
}

/** Who is changing an audit's answers (`I3AuditDetail.editing`). */
function editingOf(audit: {
    campaign: { status: RecordStatus } | null;
    request: { withdrawnAt: Date | null; tokenHash: string | null; expiresAt: Date | null } | null;
    formInstance: { formStatus: string; user: { name: string } | null };
}): I3AuditDetail["editing"] {
    const { campaign, request, formInstance } = audit;
    if (
        request === null ||
        request.withdrawnAt !== null ||
        campaign?.status !== "Active" ||
        formInstance.formStatus !== "Draft"
    ) {
        return null;
    }
    if (formInstance.user) return { by: "Officer", officerName: formInstance.user.name };
    // Only while their link is live, as `findRequestByToken` in `i3-audit-public.ts` has it.
    return hasLiveLink(request) ? { by: "Member", officerName: null } : null;
}

/**
 * Why an audit's fixes can't be applied, or null when they can (decision 10 of
 * `docs/plans/2026-12-03-i3-audits.md`): only while its campaign is Active and its member isn't
 * withdrawn. A standalone audit's always can.
 */
function applyRefusal(audit: {
    memberName: string;
    campaign: { name: string; status: RecordStatus } | null;
    request: { withdrawnAt: Date | null } | null;
}): string | null {
    if (audit.campaign === null) return null;
    if (audit.campaign.status !== "Active") {
        return `Audit Campaign ${audit.campaign.name} is ${audit.campaign.status}, so its fixes can't be applied.`;
    }
    if (audit.request?.withdrawnAt) return `${audit.memberName} has been withdrawn.`;
    return null;
}

// Differences from D4H

/** An audit as the differences compare it. */
type ComparedAudit = {
    id: I3AuditId;
    d4hMemberId: number;
    memberName: string;
    heldItems: I3AuditHeldItem[];
    answers: I3AuditResponseData;
};

const comparedSelect = {
    id: true,
    d4hMemberId: true,
    memberName: true,
    heldItems: true,
    answers: true,
} as const;

function toComparedAudit(audit: {
    id: string;
    d4hMemberId: number;
    memberName: string;
    heldItems: unknown;
    answers: unknown;
}): ComparedAudit {
    return {
        id: I3AuditId.schema.parse(audit.id),
        d4hMemberId: audit.d4hMemberId,
        memberName: audit.memberName,
        heldItems: z.array(I3AuditHeldItem).parse(audit.heldItems),
        answers: I3AuditResponseData.parse(audit.answers),
    };
}

/**
 * Compare audits of one D4H team with D4H now (decisions 4–6 of
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`): the live comparison over the audits'
 * members, the D4H team's current members, open tasks and the token's permissions from
 * `readWhoami`. Shared by the differences reads and `applyFixes`, so an apply acts on exactly what
 * the page would show. With `freshMembers`, the team's members are read from D4H rather than the
 * hours-long cache.
 *
 * @throws NotFoundError if the token doesn't reach the D4H team.
 */
async function compareAudits(
    ctx: OrgServiceContext,
    {
        accessToken,
        d4hTeamId,
        templates,
        audits,
        readWhoami,
        freshMembers = false,
    }: {
        accessToken: D4HAccessToken_ServerOnly;
        d4hTeamId: number;
        templates: readonly I3AuditTemplate[];
        audits: readonly ComparedAudit[];
        readWhoami: () => Promise<D4HWhoami>;
        freshMembers?: boolean;
    },
) {
    // Checks the token reaches the team, before the rest reads it.
    const recipients = await readTeamRecipients(accessToken, d4hTeamId, { fresh: freshMembers });
    const [whoami, openTasks, comparison] = await Promise.all([
        readWhoami(),
        D4HTasks.listOpen(ctx, { d4hTeamIds: [d4hTeamId] }),
        snapshotCampaignMembers(ctx, {
            accessToken,
            d4hTeamId,
            templates,
            members: audits.map((audit) => ({
                id: audit.d4hMemberId,
                name: audit.memberName,
            })),
        }),
    ]);

    const teamPermissions = whoami.members.find(
        (membership) => membership.owner.id === d4hTeamId,
    )?.permissions;
    const permissions = {
        update: hasD4HTeamPermission(teamPermissions, "Equipment", "UPDATE"),
        create: hasD4HTeamPermission(teamPermissions, "Equipment", "CREATE"),
    };
    const inTeam = new Set(recipients.map((recipient) => recipient.id));
    const liveByMember = new Map(
        comparison.members.map((snapshot) => [snapshot.member.id, snapshot.live]),
    );
    const tasks = openTasks.map(({ task }) => ({ resourceId: task.resourceId, kind: task.kind }));

    return {
        permissions,
        comparison,
        members: audits.map((audit) => {
            const live = liveByMember.get(audit.d4hMemberId) ?? {};
            return {
                audit,
                inTeam: inTeam.has(audit.d4hMemberId),
                live,
                differences: diffAnswers({
                    templates,
                    liveTemplateIds: comparison.liveTemplateIds,
                    snapshotHeld: audit.heldItems,
                    live,
                    answer: audit.answers,
                    openTasks: tasks,
                    permissions,
                    inTeam: inTeam.has(audit.d4hMemberId),
                    variantD4H: comparison.variantD4H,
                    templateD4H: comparison.templateD4H,
                }),
            };
        }),
    };
}

/**
 * The audits' differences as the pages show them. The token's permissions come from a cached
 * whoami: they decide what's shown, and an apply re-reads them.
 */
async function readDifferences(
    ctx: OrgServiceContext,
    input: {
        accessToken: D4HAccessToken_ServerOnly;
        d4hTeamId: number;
        templates: readonly I3AuditTemplate[];
        audits: readonly ComparedAudit[];
    },
): Promise<I3AuditDifferences> {
    const { permissions, members } = await compareAudits(ctx, {
        ...input,
        readWhoami: () => fetchD4HWhoamiCached(toD4HCredentialRef(input.accessToken)),
    });
    return {
        permissions,
        members: members.map(({ audit, inTeam, differences }) => ({
            auditId: audit.id,
            memberName: audit.memberName,
            inTeam,
            differences,
        })),
    };
}

/**
 * One audit's differences from D4H, compared as `listCampaignDifferences` does, with the audit's
 * member the only entry. Read whether or not its fixes can be applied.
 *
 * @throws NotFoundError if the audit isn't in the organization, or the token doesn't reach its D4H
 * team.
 */
export async function listAuditDifferences(
    ctx: OrgServiceContext,
    { accessToken, auditId }: { accessToken: D4HAccessToken_ServerOnly; auditId: I3AuditId },
): Promise<I3AuditDifferences> {
    const audit = await ctx.prisma.i3Audit.findFirst({
        where: { id: auditId, organizationId: ctx.organizationId },
        select: { ...comparedSelect, d4hTeamId: true, templates: true },
    });
    if (!audit) throw new NotFoundError(`I3Audit(id=${auditId}) not found.`);

    return readDifferences(ctx, {
        accessToken,
        d4hTeamId: audit.d4hTeamId,
        templates: z.array(I3AuditTemplate).parse(audit.templates),
        audits: [toComparedAudit(audit)],
    });
}

/**
 * The campaign's differences from D4H, per submitted (and not withdrawn) member, by member name
 * (decisions 4–6 of `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`): each member's last
 * submitted answer against their snapshotted held items and what D4H records as issued to them
 * now, read live. A member no longer in the D4H team is still compared. Members with no
 * differences are included.
 *
 * @throws NotFoundError if the campaign isn't in the organization, or the token doesn't reach its
 * D4H team.
 */
export async function listCampaignDifferences(
    ctx: OrgServiceContext,
    {
        accessToken,
        campaignId,
    }: { accessToken: D4HAccessToken_ServerOnly; campaignId: I3AuditCampaignId },
): Promise<I3AuditDifferences> {
    const campaign = await ctx.prisma.i3AuditCampaign.findFirst({
        where: { id: campaignId, organizationId: ctx.organizationId },
        select: {
            d4hTeamId: true,
            templates: true,
            audits: { where: { request: { withdrawnAt: null } }, select: comparedSelect },
        },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);

    return readDifferences(ctx, {
        accessToken,
        d4hTeamId: campaign.d4hTeamId,
        templates: z.array(I3AuditTemplate).parse(campaign.templates),
        audits: campaign.audits
            .map(toComparedAudit)
            .toSorted((a, b) => a.memberName.localeCompare(b.memberName)),
    });
}

/** The D4H calls `applyFixes` makes, injectable so tests never reach D4H. */
export interface I3AuditApplyDeps {
    /** Uncached: what an apply may write rests on the token's permissions now. */
    fetchWhoami: (token: D4HAccessToken_ServerOnly) => Promise<D4HWhoami>;
    patchD4HEquipmentItem: typeof patchD4HEquipmentItem;
    createD4HEquipmentItem: typeof createD4HEquipmentItem;
}

export const defaultI3AuditApplyDeps: I3AuditApplyDeps = {
    fetchWhoami: fetchD4HWhoami,
    patchD4HEquipmentItem,
    createD4HEquipmentItem,
};

/**
 * Apply an audit's selected differences from D4H (decisions 6–8 of
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`). They're recomputed live,
 * with the token's permissions read uncached (and the team's members too, when an `unrecorded:`
 * key would create an item located with the member), and only the keys still present and
 * selectable are acted on, each by its recomputed fix: `patch-lost` marks the item LOST in D4H,
 * `create` creates it in D4H located with the member (after re-checking its template still fits
 * the team), and `task` queues a D4H task. A key names its fix (`fixFingerprint`), so one whose
 * fix has changed since it was shown is no longer present, and is skipped like any other.
 *
 * Each D4H write is logged after it succeeds, and each task as it's queued, in one log batch
 * opened in the same transaction as the first entry, so an apply that writes nothing logs nothing
 * and leaves no empty batch. A failed fix doesn't stop the rest; it's reported with why. A D4H
 * write whose log entry fails is still reported applied, with a warning, since D4H has it.
 *
 * @throws NotFoundError if the audit isn't in the organization, or the token doesn't reach its D4H
 * team.
 * @throws ValidationError if its campaign isn't Active, or its member is withdrawn.
 */
export async function applyFixes(
    ctx: OrgServiceContext,
    {
        accessToken,
        auditId,
        keys,
    }: { accessToken: D4HAccessToken_ServerOnly; auditId: I3AuditId; keys: string[] },
    deps: I3AuditApplyDeps = defaultI3AuditApplyDeps,
): Promise<I3AuditApplyResult> {
    const record = await ctx.prisma.i3Audit.findFirst({
        where: { id: auditId, organizationId: ctx.organizationId },
        select: {
            ...comparedSelect,
            d4hTeamId: true,
            templates: true,
            formInstanceId: true,
            bundle: { select: { name: true } },
            campaign: { select: { id: true, name: true, status: true } },
            request: { select: { id: true, withdrawnAt: true } },
        },
    });
    if (!record) throw new NotFoundError(`I3Audit(id=${auditId}) not found.`);
    const refusal = applyRefusal(record);
    if (refusal !== null) throw new ValidationError(refusal);

    const { d4hTeamId, request } = record;
    const templates = z.array(I3AuditTemplate).parse(record.templates);
    const audit = toComparedAudit(record);

    const { comparison, members } = await compareAudits(ctx, {
        accessToken,
        d4hTeamId,
        templates,
        audits: [audit],
        readWhoami: () => deps.fetchWhoami(accessToken),
        // A create locates the item with the member: don't trust a cached "still in the team".
        freshMembers: keys.some((key) => key.startsWith("unrecorded:")),
    });
    const [{ live, differences }] = members;
    const differenceByKey = new Map(differences.map((difference) => [difference.key, difference]));
    const liveById = new Map(
        Object.values(live)
            .flat()
            .map((item) => [item.id, item]),
    );

    // The batch is written with its first entry, in the same transaction, so a failed first
    // write leaves no empty batch.
    const batchId = LogBatchId.create();
    const batchCtx = withBatch(ctx, batchId);
    let batchOpened = false;
    /** The batch's create, while it hasn't been written; `undefined` once it has. */
    const openBatch = () =>
        batchOpened
            ? undefined
            : createLogBatch(
                  {
                      id: batchId,
                      operationKey: "i3-audit-apply-fixes",
                      userId: ctx.userId,
                      description: `Audit fixes applied for ${audit.memberName}`,
                  },
                  ctx.prisma,
              );
    /**
     * Log a D4H write that has already succeeded. A failure here doesn't undo the write, so it's
     * returned as a warning rather than thrown, and logged server-side.
     */
    async function logApplied(
        options: Parameters<OrgServiceContext["logEvent"]>[0],
    ): Promise<string | undefined> {
        try {
            const batch = openBatch();
            await ctx.prisma.$transaction([...(batch ? [batch] : []), batchCtx.logEvent(options)]);
            batchOpened = true;
            return undefined;
        } catch (err) {
            console.error(
                `Audit apply for I3Audit(id=${auditId}): ${options.description ?? options.objectId} succeeded in D4H, but its log entry failed:`,
                err,
            );
            return "Done in D4H, but not recorded in the AVUT history.";
        }
    }

    let fitContext: Promise<I3Templates.D4HTeamFitContext> | null = null;
    const readFitContext = () =>
        (fitContext ??= I3Templates.getD4HTeamFitContext(ctx, { accessToken, teamId: d4hTeamId }));

    const refs = [
        { objectType: "I3Audit" as const, objectId: auditId, role: "context" as const },
        ...(request
            ? [
                  {
                      objectType: "I3AuditRequest" as const,
                      objectId: request.id,
                      role: "context" as const,
                  },
              ]
            : []),
    ];
    // The campaign, or a standalone audit's bundle, unless that's purged.
    const source = record.campaign?.name ?? record.bundle?.name;
    const reported = `Audit${source ? ` ${source}` : ""}: ${audit.memberName} reported`;

    const result: I3AuditApplyResult = {
        auditId,
        campaignId: record.campaign && I3AuditCampaignId.schema.parse(record.campaign.id),
        applied: [],
        queued: [],
        skipped: [],
        failed: [],
    };

    for (const key of new Set(keys)) {
        const difference = differenceByKey.get(key);
        // Gone, or no longer selectable (queued, or the permission it needs lost): never acted on
        // from what the client sent.
        if (!difference || difference.state !== "selectable" || !difference.fix) {
            result.skipped.push({ key });
            continue;
        }
        const { fix, label, itemId } = difference;

        try {
            switch (fix.type) {
                case "patch-lost": {
                    if (itemId === null) throw new Error(`${key} has no D4H item.`);
                    const before = liveById.get(itemId)?.status ?? null;
                    await deps.patchD4HEquipmentItem(accessToken, d4hTeamId, itemId, {
                        status: "LOST",
                        updateNotes: `${reported} they don't have it.`,
                    });
                    const warning = await logApplied({
                        action: "Update",
                        objectType: "D4HEquipmentItem",
                        objectId: String(itemId),
                        description: `Marked ${label} LOST in D4H: ${audit.memberName} said they don't have it`,
                        changes: diffObject({ status: before }, { status: "LOST" }),
                        refs,
                    });
                    result.applied.push({ key, label, ...(warning ? { warning } : {}) });
                    break;
                }
                case "create": {
                    const templateD4H = comparison.templateD4H[difference.templateId];
                    const template = templates.find(({ id }) => id === difference.templateId);
                    if (!templateD4H || !template) {
                        throw new Error(`${label} is no longer linked to D4H.`);
                    }
                    const variantId = audit.answers.missing[difference.templateId]?.variantId;
                    const variantName = fix.variant
                        ? (template.variants.find(({ id }) => id === variantId)?.label ?? null)
                        : null;

                    // As I3 Issue's CheckTemplateFit: the template (or the team) may have changed
                    // since the campaign was created.
                    const { team, catalogue } = await readFitContext();
                    const fits = fix.variant
                        ? variantFitsTeam(fix.variant, templateD4H, catalogue, team)
                        : templateFitsTeam(templateD4H, catalogue, team);
                    if (!fits) {
                        throw new Error(
                            Messages.i3ItemDoesNotFitTeam({
                                templateName: template.name,
                                variantName,
                                teamTitle: team.title,
                            }),
                        );
                    }

                    const createdId = await deps.createD4HEquipmentItem(accessToken, d4hTeamId, {
                        categoryId: templateD4H.categoryId,
                        kindId: templateD4H.kindId,
                        memberId: audit.d4hMemberId,
                        serial: fix.serial,
                        brandId: fix.variant?.brandId,
                        modelId: fix.variant?.modelId,
                    });
                    // Created either way, even when D4H's response had no id to read.
                    const warning = await logApplied({
                        action: "Create",
                        objectType: "D4HEquipmentItem",
                        objectId: createdId === null ? "unknown" : String(createdId),
                        description: `Created ${label} in D4H for ${audit.memberName}: they said they have one${createdId === null ? " (D4H returned no id)" : ""}`,
                        refs,
                    });
                    result.applied.push({ key, label, ...(warning ? { warning } : {}) });
                    break;
                }
                case "task": {
                    if (itemId === null) throw new Error(`${key} has no D4H item.`);
                    const taskPayload: D4HTaskPayload = (() => {
                        switch (fix.taskKind) {
                            case "SetSerial":
                                return {
                                    kind: "SetSerial",
                                    payload: {
                                        serial: fix.serial,
                                        note: `${reported} serial ${fix.serial}.`,
                                    },
                                };
                            case "SetVariant":
                                return {
                                    kind: "SetVariant",
                                    payload: {
                                        brandId: fix.brandId,
                                        brand: fix.brand,
                                        modelId: fix.modelId,
                                        model: fix.model,
                                        note: `${reported} ${fix.brand} ${fix.model}.`,
                                    },
                                };
                            case "MarkLost":
                                return {
                                    kind: "MarkLost",
                                    payload: { note: `${reported} they don't have it.` },
                                };
                        }
                    })();
                    await D4HTasks.createTask(
                        batchCtx,
                        {
                            d4hTeamId,
                            itemId,
                            itemLabel: label,
                            formInstanceId: record.formInstanceId,
                            ...taskPayload,
                        },
                        { openBatch: openBatch() },
                    );
                    batchOpened = true;
                    result.queued.push({ key, label });
                    break;
                }
            }
        } catch (err) {
            result.failed.push({
                key,
                label,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    }

    return result;
}
