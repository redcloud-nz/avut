/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * What an I3 audit asks a member, snapshotted from a bundle and D4H, and the comparison with what
 * D4H records now. Audit campaigns (`i3-audit-campaigns.ts`) and audits (`i3-audits.ts`) both build
 * on this module, and neither imports the other.
 */

import "server-only";

import { NotFoundError, ValidationError } from "@/lib/errors";
import type { I3AuditTemplateD4H, I3AuditVariantD4H } from "@/lib/i3-audit-differences";
import { EMPTY_HELD_ANSWER } from "@/lib/i3-audit-validate";
import { compareBundle, type BundleRow, type ComparableLine } from "@/lib/i3-bundle-compare";
import type { ItemQualityResult } from "@/lib/i3-item-quality";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import type { D4HEquipmentListItem } from "@/lib/schemas/d4h/equipment-item";
import {
    I3AuditHeldItem,
    I3AuditResponseData,
    I3AuditTemplate,
    type I3AuditHeldAnswerData,
    type I3AuditProblem,
} from "@/lib/schemas/i3-audit";
import { I3BundleLine, type I3Bundle, type I3BundleId } from "@/lib/schemas/i3-bundle";
import { toD4HCredentialRef } from "@/server/d4h-access-token";
import {
    expireD4HTeamMembers,
    getD4HTeamMembers,
    getD4HTokenMetadata,
} from "@/server/d4h-api/client";
import { fetchD4HTeamEquipmentItems, filterTeamIssuedItems } from "@/server/d4h-api/equipment";

import * as I3Bundles from "./i3-bundles";
import * as I3Templates from "./i3-templates";
import type { OrgServiceContext } from "./service-context";

// Snapshot (pure)

/** An I3 variant, as the snapshot reads it. */
export type I3AuditVariantSource = {
    id: string;
    templateId: string;
    name: string;
    size: string | null;
    d4h: { brandId: number; modelId: number } | null;
};

/** An issued item with its holder, as the comparison reads it. */
export type I3AuditIssuedItem = D4HEquipmentListItem & { holder: { id: number } };

/** A D4H member, as the snapshot reads it. */
export type I3AuditMemberSource = { id: number; name: string };

export type I3AuditMemberSnapshot<M extends I3AuditMemberSource> = {
    member: M;
    /** How many of the team's templates the member holds. */
    heldCount: number;
    heldItems: I3AuditHeldItem[];
    /** The starting answer: an unanswered entry per held item. */
    response: I3AuditResponseData;
};

export type I3AuditSnapshot<M extends I3AuditMemberSource> = {
    templates: I3AuditTemplate[];
    members: I3AuditMemberSnapshot<M>[];
};

/** A held item's problems, from its quality against its template. */
function problemsOf(quality: ItemQualityResult): I3AuditProblem[] {
    const problems: I3AuditProblem[] = [];
    if (quality.missing.includes("serial")) problems.push("serial");
    if (
        quality.missing.includes("brand") ||
        quality.missing.includes("model") ||
        quality.mismatch !== null
    ) {
        problems.push("variant");
    }
    return problems;
}

/**
 * The distinct sizes of a template's offered variants, in the order the variants are listed (the
 * order they were added: an officer adds them smallest to largest, which no sort of the text gets
 * right for "S, M, L, XL").
 */
function sizeOptionsOf(variants: readonly I3AuditVariantSource[]): string[] {
    const sizes = new Set(
        variants.flatMap((variant) => {
            const size = variant.size?.trim();
            return size ? [size] : [];
        }),
    );
    return [...sizes];
}

/** Brand and model, when D4H has them, otherwise the item's ref. */
function describeItem(item: D4HEquipmentListItem): string {
    const brandModel = [item.brand.title, item.model?.title]
        .filter((part): part is string => !!part && part.trim() !== "")
        .join(" ");
    return brandModel || item.ref;
}

/**
 * One team's I3 audit snapshot, from that team's bundle comparison (decision 6a).
 *
 * - **Templates:** one per comparable line, in the comparison's order. A template offers the
 *   variants that have a D4H record and fit the team (`fittingVariantIds`), labelled with their
 *   name and carrying their size. Its `sizeOptions` are the distinct sizes of those variants,
 *   in list order (`variants` must come oldest first). With none, a need for a template with
 *   variants asks for a free-text size, which may be left blank (`comesInSizes`, `sizeRequired`).
 * - **Held items:** one per counted item (LOST items don't count) of each held line, each item
 *   once, under the first line it matches. Its `variantId` is the variant whose D4H brand and model
 *   both equal the item's, when that variant is offered; otherwise `null`. A match that isn't
 *   offered (it doesn't fit the team) is a `"variant"` problem, so the member is asked.
 * - **Answer:** an unanswered entry per held item; nothing answered.
 */
export function buildI3AuditSnapshot<M extends I3AuditMemberSource>({
    columns,
    rows,
    variants,
    fittingVariantIds,
}: {
    columns: readonly ComparableLine<I3BundleLine>[];
    rows: readonly BundleRow<M, I3AuditIssuedItem>[];
    variants: readonly I3AuditVariantSource[];
    fittingVariantIds: readonly string[];
}): I3AuditSnapshot<M> {
    const fitting = new Set(fittingVariantIds);
    /** Per column, every variant of its template with a D4H record, fitting the team or not. */
    const recorded = columns.map((column) =>
        variants
            .filter((variant) => variant.templateId === column.template.id && variant.d4h !== null)
            .toSorted((a, b) => a.name.localeCompare(b.name)),
    );
    const offered = recorded.map((candidates) =>
        candidates.filter((variant) => fitting.has(variant.id)),
    );

    const templates = columns.map((column, index): I3AuditTemplate => {
        // `variants` comes in list order; `offered` is sorted by name for the chips.
        const offeredIds = new Set(offered[index].map((variant) => variant.id));
        const sizeOptions = sizeOptionsOf(variants.filter((variant) => offeredIds.has(variant.id)));
        return {
            id: column.template.id,
            category: column.template.d4h.categoryTitle,
            name: column.template.name,
            variants: offered[index].map((variant) => ({
                id: variant.id,
                label: variant.name,
                size: variant.size,
            })),
            requireSN: column.template.d4h.requireSN,
            sizeOptions,
        };
    });

    const members = rows.map((row): I3AuditMemberSnapshot<M> => {
        // Two templates can share a D4H kind, so one item can turn up under both columns. Answers
        // are keyed by item id, so it's listed once, under the first.
        const seen = new Set<number>();
        const heldItems = row.cells.flatMap((cell, index) =>
            cell.items.flatMap(({ item, quality }): I3AuditHeldItem[] => {
                if (seen.has(item.id)) return [];
                seen.add(item.id);
                const matched = recorded[index].find(
                    (variant) =>
                        variant.d4h !== null &&
                        variant.d4h.brandId === item.brand.id &&
                        variant.d4h.modelId === (item.model?.id ?? null),
                );
                const isOffered = matched !== undefined && offered[index].includes(matched);
                const problems = problemsOf(quality);
                // A variant that doesn't fit the team isn't one the member can pick: ask them.
                if (matched && !isOffered && !problems.includes("variant")) {
                    problems.push("variant");
                }
                return [
                    {
                        id: String(item.id),
                        templateId: columns[index].template.id,
                        description: describeItem(item),
                        serial: item.serial,
                        variantId: isOffered ? matched.id : null,
                        problems,
                    },
                ];
            }),
        );
        const held: Record<string, I3AuditHeldAnswerData> = Object.fromEntries(
            // Unanswered: a pre-ticked "Correct" would read as already answered (checkpoint 2).
            heldItems.map((held) => [held.id, EMPTY_HELD_ANSWER]),
        );
        return {
            member: row.member,
            heldCount: row.heldCount,
            heldItems,
            response: { held, missing: {}, extras: [], comments: "" },
        };
    });

    return { templates, members };
}

// The D4H team

/** A D4H member of an audit campaign's team, with the email the form is sent to. */
export type I3AuditRecipient = I3AuditMemberSource & {
    /** Trimmed; `null` when D4H has none. */
    email: string | null;
};

/** A D4H member's email as an I3 audit is sent to it: trimmed, or `null` when D4H has none. */
export function emailOf(member: { email?: { value: string } | null }): string | null {
    return member.email?.value.trim() || null;
}

/**
 * Check the caller's D4H token reaches a campaign's D4H team.
 *
 * @throws NotFoundError if it doesn't.
 */
export async function requireReachableD4HTeam(
    accessToken: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
): Promise<void> {
    const { d4HTeams } = await getD4HTokenMetadata(toD4HCredentialRef(accessToken));
    if (!d4HTeams.some((candidate) => candidate.id === d4hTeamId)) {
        throw new NotFoundError(`D4H team ${d4hTeamId} not found.`);
    }
}

/**
 * The current members of a campaign's D4H team, as recipients. With `fresh`, read from D4H rather
 * than the hours-long cache.
 *
 * @throws NotFoundError if the token doesn't reach the D4H team.
 */
export async function readTeamRecipients(
    accessToken: D4HAccessToken_ServerOnly,
    d4hTeamId: number,
    { fresh = false }: { fresh?: boolean } = {},
): Promise<I3AuditRecipient[]> {
    const credentialRef = toD4HCredentialRef(accessToken);
    await requireReachableD4HTeam(accessToken, d4hTeamId);
    if (fresh) expireD4HTeamMembers(credentialRef, d4hTeamId);
    const members = await getD4HTeamMembers(credentialRef, d4hTeamId);
    return members.map(
        (member): I3AuditRecipient => ({
            id: member.id,
            name: member.name,
            email: emailOf(member),
        }),
    );
}

// Templates and members, as D4H has them

/**
 * The bundle's templates as one D4H team is asked them: its comparable lines for that team, with
 * the variants that fit it, as the caller's D4H token sees it. Reads no members or equipment: a
 * campaign is created with none, and members are snapshotted as they're added.
 *
 * @throws NotFoundError if the bundle isn't in the organization, or the token doesn't reach the team.
 * @throws ValidationError if the bundle is Deleted.
 */
export async function snapshotTemplates(
    ctx: OrgServiceContext,
    {
        accessToken,
        bundleId,
        d4hTeamId,
    }: { accessToken: D4HAccessToken_ServerOnly; bundleId: I3BundleId; d4hTeamId: number },
): Promise<{ bundle: I3Bundle; templates: I3AuditTemplate[] }> {
    const [, bundleWithLines] = await Promise.all([
        requireReachableD4HTeam(accessToken, d4hTeamId),
        I3Bundles.getWithLines(ctx, bundleId),
    ]);

    if (!bundleWithLines) throw new NotFoundError(`I3Bundle(id=${bundleId}) not found.`);
    const { bundle, lines } = bundleWithLines;
    if (bundle.status !== "Active") {
        throw new ValidationError(`I3Bundle(id=${bundleId}) is ${bundle.status}.`);
    }

    const [variants, fits] = await Promise.all([
        ctx.prisma.i3TemplateVariant.findMany({
            where: { templateId: { in: lines.map((line) => line.template.id) } },
            include: { d4h: true },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        }),
        I3Templates.listFitsForD4HTeam(ctx, { accessToken, teamId: d4hTeamId }),
    ]);
    const variantSources = variants.map(
        (variant): I3AuditVariantSource => ({
            id: variant.id,
            templateId: variant.templateId,
            name: variant.name,
            size: variant.size,
            d4h: variant.d4h
                ? { brandId: variant.d4h.brandId, modelId: variant.d4h.modelId }
                : null,
        }),
    );

    const { columns } = compareBundle({
        lines,
        members: [],
        items: [],
        fittingTemplateIds: fits.templateIds,
    });
    const { templates } = buildI3AuditSnapshot<I3AuditMemberSource>({
        columns,
        rows: [],
        variants: variantSources,
        fittingVariantIds: fits.variantIds,
    });
    return { bundle, templates };
}

/** A member's snapshot, with the items D4H records as issued to them now. */
export type I3AuditLiveMemberSnapshot<M extends I3AuditMemberSource> = I3AuditMemberSnapshot<M> & {
    /**
     * Per stored template present in the comparison (keyed by template id), the member's
     * counted items of its column: matched by D4H kind, LOST left out, so one item can appear
     * under two templates that share a kind. Unlike `heldItems`, not first-template-wins.
     */
    live: Record<string, I3AuditIssuedItem[]>;
};

export type I3AuditLiveComparison<M extends I3AuditMemberSource> = {
    members: I3AuditLiveMemberSnapshot<M>[];
    /**
     * The stored templates present in the comparison. One absent (its I3 template since deleted,
     * or since unlinked from D4H) matches no items.
     */
    liveTemplateIds: string[];
    /**
     * Per stored template id, its I3 template's current D4H record; absent when it has none. With
     * the category and kind an `Unrecorded` fix creates the item as.
     */
    templateD4H: Record<string, I3AuditTemplateD4H & { categoryId: number; kindId: number }>;
    /** Per variant id of the stored templates, its current D4H record; absent when it has none. */
    variantD4H: Record<string, I3AuditVariantD4H>;
};

/**
 * Compare the given members against the campaign's stored templates (decision 7 of the campaigns
 * plan), not the bundle as it is now, with the D4H team's equipment read from D4H: what each
 * member would be asked, and what they hold now. Adding members passes the D4H team's current
 * members (`readTeamRecipients`), so a member added later is asked about the same templates as
 * everyone else. The differences pass the members of the audits they compare, so one who has since
 * left the team is still compared (decision 4 of
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`).
 *
 * Each stored template is matched by its I3 template's current D4H type and rules. One since
 * deleted, or since unlinked from D4H, matches no items. Only the variants the stored template
 * offers are offered, so a held item's `variantId` is always one the member can pick.
 *
 * The caller checks the token reaches the D4H team.
 */
export async function snapshotCampaignMembers<M extends I3AuditMemberSource>(
    ctx: OrgServiceContext,
    {
        accessToken,
        d4hTeamId,
        templates,
        members,
    }: {
        accessToken: D4HAccessToken_ServerOnly;
        d4hTeamId: number;
        templates: readonly I3AuditTemplate[];
        members: readonly M[];
    },
): Promise<I3AuditLiveComparison<M>> {
    const [records, items] = await Promise.all([
        ctx.prisma.i3Template.findMany({
            where: {
                id: { in: templates.map((template) => template.id) },
                organizationId: ctx.organizationId,
            },
            include: {
                d4h: true,
                variants: {
                    include: { d4h: true },
                    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
                },
            },
        }),
        fetchD4HTeamEquipmentItems(accessToken, d4hTeamId),
    ]);
    const recordById = new Map(records.map((record) => [record.id, record]));

    // In the stored order, the order the campaign's templates were snapshotted in: an item
    // matching two templates is listed under the first, as at create.
    const lines = templates.flatMap((template): I3BundleLine[] => {
        const record = recordById.get(template.id);
        if (!record) return [];
        return [
            I3BundleLine.schema.parse({
                template: {
                    id: record.id,
                    name: record.name,
                    status: record.status,
                    d4h: record.d4h
                        ? {
                              categoryId: record.d4h.categoryId,
                              categoryTitle: record.d4h.categoryTitle,
                              kindId: record.d4h.kindId,
                              kindTitle: record.d4h.kindTitle,
                              requireSN: record.d4h.requireSN,
                              brandModelRule: record.d4h.brandModelRule,
                          }
                        : null,
                    variants: record.variants.flatMap((variant) =>
                        variant.d4h
                            ? [{ brandId: variant.d4h.brandId, modelId: variant.d4h.modelId }]
                            : [],
                    ),
                },
            }),
        ];
    });
    const variantSources = records.flatMap((record) =>
        record.variants.map(
            (variant): I3AuditVariantSource => ({
                id: variant.id,
                templateId: variant.templateId,
                name: variant.name,
                size: variant.size,
                d4h: variant.d4h
                    ? { brandId: variant.d4h.brandId, modelId: variant.d4h.modelId }
                    : null,
            }),
        ),
    );

    const issued = filterTeamIssuedItems(items, d4hTeamId).map(
        ({ item, holderId }): I3AuditIssuedItem => ({ ...item, holder: { id: holderId } }),
    );

    const comparison = compareBundle({
        lines,
        members,
        items: issued,
        // The stored templates fitted the team when the campaign was created.
        fittingTemplateIds: templates.map((template) => template.id),
    });
    const snapshot = buildI3AuditSnapshot({
        columns: comparison.columns,
        rows: comparison.rows,
        variants: variantSources,
        fittingVariantIds: templates.flatMap((template) =>
            template.variants.map((variant) => variant.id),
        ),
    });
    // `buildI3AuditSnapshot` keeps the comparison's row order.
    return {
        members: snapshot.members.map(
            (member, index): I3AuditLiveMemberSnapshot<M> => ({
                ...member,
                live: Object.fromEntries(
                    comparison.columns.map((column, columnIndex) => [
                        column.template.id,
                        comparison.rows[index].cells[columnIndex].items.map(({ item }) => item),
                    ]),
                ),
            }),
        ),
        liveTemplateIds: comparison.columns.map((column) => column.template.id),
        templateD4H: Object.fromEntries(
            records.flatMap((record) =>
                record.d4h
                    ? [
                          [
                              record.id,
                              {
                                  categoryId: record.d4h.categoryId,
                                  kindId: record.d4h.kindId,
                                  kindTitle: record.d4h.kindTitle,
                              },
                          ],
                      ]
                    : [],
            ),
        ),
        variantD4H: Object.fromEntries(
            records.flatMap((record) =>
                record.variants.flatMap(({ id, d4h }) =>
                    d4h
                        ? [
                              [
                                  id,
                                  {
                                      brandId: d4h.brandId,
                                      brandTitle: d4h.brandTitle,
                                      modelId: d4h.modelId,
                                      modelTitle: d4h.modelTitle,
                                  },
                              ],
                          ]
                        : [],
                ),
            ),
        ),
    };
}
