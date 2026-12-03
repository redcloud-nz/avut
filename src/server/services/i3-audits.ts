/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * Submitted I3 audits: what members need, how their answers differ from D4H, and applying the
 * fixes. See `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`.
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
    I3AuditRequestId,
    I3AuditResponseData,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";
import { LogBatchId } from "@/lib/schemas/log-entry";
import { toD4HCredentialRef } from "@/server/d4h-access-token";
import { fetchD4HWhoami, fetchD4HWhoamiCached } from "@/server/d4h-api/client";
import { createD4HEquipmentItem, patchD4HEquipmentItem } from "@/server/d4h-api/equipment";
import { createLogBatch } from "@/server/log-entry";
import { Messages } from "@/trpc/messages";

import * as D4HTasks from "./d4h-tasks";
import { readTeamRecipients, requireActive, snapshotCampaignMembers } from "./i3-audit-snapshot";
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

// Differences from D4H

/** A submitted, not withdrawn, request as the differences compare it. */
type DifferenceRequest = {
    id: I3AuditRequestId;
    d4hMemberId: number;
    memberName: string;
    heldItems: I3AuditHeldItem[];
    answer: I3AuditResponseData;
};

/**
 * Compare requests of a campaign with D4H now (decisions 4–6 of
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`): the live comparison over the requests'
 * members, the D4H team's current members, open tasks and the token's permissions from
 * `readWhoami`. Shared by `listDifferences` and `applyFixes`, so an apply acts on exactly what
 * the page would show. With `freshMembers`, the team's members are read from D4H rather than the
 * hours-long cache.
 *
 * @throws NotFoundError if the token doesn't reach the D4H team.
 */
async function compareRequests(
    ctx: OrgServiceContext,
    {
        accessToken,
        d4hTeamId,
        templates,
        requests,
        readWhoami,
        freshMembers = false,
    }: {
        accessToken: D4HAccessToken_ServerOnly;
        d4hTeamId: number;
        templates: readonly I3AuditTemplate[];
        requests: readonly DifferenceRequest[];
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
            members: requests.map((request) => ({
                id: request.d4hMemberId,
                name: request.memberName,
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
        members: requests.map((request) => {
            const live = liveByMember.get(request.d4hMemberId) ?? {};
            return {
                request,
                inTeam: inTeam.has(request.d4hMemberId),
                live,
                differences: diffAnswers({
                    templates,
                    liveTemplateIds: comparison.liveTemplateIds,
                    snapshotHeld: request.heldItems,
                    live,
                    answer: request.answer,
                    openTasks: tasks,
                    permissions,
                    inTeam: inTeam.has(request.d4hMemberId),
                    variantD4H: comparison.variantD4H,
                    templateD4H: comparison.templateD4H,
                }),
            };
        }),
    };
}

/**
 * The campaign's differences from D4H, per submitted (and not withdrawn) member, by member name
 * (decisions 4–6 of `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`): each member's last
 * submitted answer against their snapshotted held items and what D4H records as issued to them
 * now, read live. A member no longer in the D4H team is still compared. Members with no
 * differences are included. The token's permissions come from a cached whoami: they decide what's
 * shown, and an apply re-reads them.
 *
 * @throws NotFoundError if the campaign isn't in the organization, or the token doesn't reach its
 * D4H team.
 */
export async function listDifferences(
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
            requests: {
                where: { audit: { isNot: null }, withdrawnAt: null },
                select: {
                    id: true,
                    d4hMemberId: true,
                    memberName: true,
                    heldItems: true,
                    audit: { select: { answers: true } },
                },
            },
        },
    });
    if (!campaign) throw new NotFoundError(`I3AuditCampaign(id=${campaignId}) not found.`);
    const requests = campaign.requests
        .flatMap((request) =>
            request.audit === null
                ? []
                : [
                      {
                          id: I3AuditRequestId.schema.parse(request.id),
                          d4hMemberId: request.d4hMemberId,
                          memberName: request.memberName,
                          heldItems: z.array(I3AuditHeldItem).parse(request.heldItems),
                          answer: I3AuditResponseData.parse(request.audit.answers),
                      },
                  ],
        )
        .toSorted((a, b) => a.memberName.localeCompare(b.memberName));

    const { permissions, members } = await compareRequests(ctx, {
        accessToken,
        d4hTeamId: campaign.d4hTeamId,
        templates: z.array(I3AuditTemplate).parse(campaign.templates),
        requests,
        readWhoami: () => fetchD4HWhoamiCached(toD4HCredentialRef(accessToken)),
    });

    return {
        permissions,
        members: members.map(({ request, inTeam, differences }) => ({
            requestId: request.id,
            memberName: request.memberName,
            inTeam,
            differences,
        })),
    };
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
 * Apply a member's selected differences from D4H (decisions 6–8 of
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`). Their differences are recomputed live,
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
 * @throws NotFoundError if the request isn't in the organization, or the token doesn't reach the
 * campaign's D4H team.
 * @throws ValidationError if the campaign isn't Active, or the member is withdrawn or hasn't
 * submitted.
 */
export async function applyFixes(
    ctx: OrgServiceContext,
    {
        accessToken,
        requestId,
        keys,
    }: { accessToken: D4HAccessToken_ServerOnly; requestId: I3AuditRequestId; keys: string[] },
    deps: I3AuditApplyDeps = defaultI3AuditApplyDeps,
): Promise<I3AuditApplyResult> {
    const record = await ctx.prisma.i3AuditRequest.findFirst({
        where: { id: requestId, organizationId: ctx.organizationId },
        select: {
            campaignId: true,
            d4hMemberId: true,
            memberName: true,
            heldItems: true,
            withdrawnAt: true,
            audit: { select: { answers: true } },
            formInstanceId: true,
            campaign: { select: { name: true, status: true, d4hTeamId: true, templates: true } },
        },
    });
    if (!record) throw new NotFoundError(`I3AuditRequest(id=${requestId}) not found.`);
    requireActive(record.campaign);
    if (record.withdrawnAt !== null) {
        throw new ValidationError(`${record.memberName} has been withdrawn.`);
    }
    if (record.audit === null) {
        throw new ValidationError(`${record.memberName} hasn't submitted their audit.`);
    }
    const campaignId = I3AuditCampaignId.schema.parse(record.campaignId);
    const { d4hTeamId, name: campaignName } = record.campaign;
    const templates = z.array(I3AuditTemplate).parse(record.campaign.templates);
    const request: DifferenceRequest = {
        id: requestId,
        d4hMemberId: record.d4hMemberId,
        memberName: record.memberName,
        heldItems: z.array(I3AuditHeldItem).parse(record.heldItems),
        answer: I3AuditResponseData.parse(record.audit.answers),
    };

    const { comparison, members } = await compareRequests(ctx, {
        accessToken,
        d4hTeamId,
        templates,
        requests: [request],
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
                      description: `Audit fixes applied for ${request.memberName}`,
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
                `Audit apply for I3AuditRequest(id=${requestId}): ${options.description ?? options.objectId} succeeded in D4H, but its log entry failed:`,
                err,
            );
            return "Done in D4H, but not recorded in the AVUT history.";
        }
    }

    let fitContext: Promise<I3Templates.D4HTeamFitContext> | null = null;
    const readFitContext = () =>
        (fitContext ??= I3Templates.getD4HTeamFitContext(ctx, { accessToken, teamId: d4hTeamId }));

    const refs = [
        { objectType: "I3AuditRequest" as const, objectId: requestId, role: "context" as const },
    ];
    const reported = `Audit ${campaignName}: ${request.memberName} reported`;

    const result: I3AuditApplyResult = {
        campaignId,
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
                        description: `Marked ${label} LOST in D4H: ${request.memberName} said they don't have it`,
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
                    const variantId = request.answer.missing[difference.templateId]?.variantId;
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
                        memberId: request.d4hMemberId,
                        serial: fix.serial,
                        brandId: fix.variant?.brandId,
                        modelId: fix.variant?.modelId,
                    });
                    // Created either way, even when D4H's response had no id to read.
                    const warning = await logApplied({
                        action: "Create",
                        objectType: "D4HEquipmentItem",
                        objectId: createdId === null ? "unknown" : String(createdId),
                        description: `Created ${label} in D4H for ${request.memberName}: they said they have one${createdId === null ? " (D4H returned no id)" : ""}`,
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
