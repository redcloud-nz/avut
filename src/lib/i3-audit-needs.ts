/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * An audit campaign's needs report: what its members asked for, as a purchase list. Built from
 * the requests' last submitted answers only (decisions 1–3 of
 * `docs/plans/2026-11-28-self-audit-needs-and-fixes.md`); the caller picks the requests. Needs
 * are counted by template and size, not variant: the officer picks the model (decision 6 of
 * `docs/plans/2026-12-06-i3-audit-checklist.md`).
 */

import * as z from "zod";

import { csvCell } from "@/lib/csv";
import { needReason, needSize, NO_SIZE, type I3AuditRow } from "@/lib/i3-audit-validate";
import type { I3AuditHeldItem, I3AuditResponseData, I3AuditTemplate } from "@/lib/schemas/i3-audit";

/** One request as the report reads it: who answered, what they were asked, what they said. */
export type I3AuditNeedsSource = {
    memberName: string;
    heldItems: readonly I3AuditHeldItem[];
    submittedData: I3AuditResponseData;
};

export type I3AuditNeedsInput = {
    /** The campaign's stored templates, in their stored order. */
    templates: readonly I3AuditTemplate[];
    requests: readonly I3AuditNeedsSource[];
};

/** Needs of one template and size. */
export const I3AuditNeedsGroup = z.object({
    templateId: z.string(),
    templateName: z.string(),
    category: z.string(),
    size: z.string(),
    count: z.number(),
    /** One per need, sorted: a member who needs two appears twice. */
    members: z.array(z.string()),
});
export type I3AuditNeedsGroup = z.infer<typeof I3AuditNeedsGroup>;

/** Something a member needs that isn't on the list. */
export const I3AuditExtraNeed = z.object({
    memberName: z.string(),
    item: z.string(),
    size: z.string(),
    notes: z.string(),
});
export type I3AuditExtraNeed = z.infer<typeof I3AuditExtraNeed>;

/** The needs report: the grouped needs on the list, and the needs not on it. */
export const I3AuditNeedsReport = z.object({
    groups: z.array(I3AuditNeedsGroup),
    extras: z.array(I3AuditExtraNeed),
});
export type I3AuditNeedsReport = z.infer<typeof I3AuditNeedsReport>;

type Need = {
    templateIndex: number;
    template: I3AuditTemplate;
    size: string;
    memberName: string;
    reason: "Replacement" | "Has none";
    notes: string;
};

const collator = new Intl.Collator("en", { numeric: true });

/** Every need on the list, sorted by template (stored order), size, then member. */
function listNeeds({ templates, requests }: I3AuditNeedsInput): Need[] {
    const templateIndex = new Map(templates.map((template, index) => [template.id, index]));

    const needs = requests.flatMap(({ memberName, heldItems, submittedData }) => {
        const answered: { templateId: string; row: I3AuditRow }[] = [
            ...heldItems.flatMap((held) => {
                const answer = submittedData.held[held.id];
                return answer
                    ? [
                          {
                              templateId: held.templateId,
                              row: { kind: "held" as const, held, answer },
                          },
                      ]
                    : [];
            }),
            ...Object.entries(submittedData.missing).map(([templateId, answer]) => ({
                templateId,
                row: { kind: "missing" as const, answer },
            })),
        ];
        return answered.flatMap(({ templateId, row }): Need[] => {
            const index = templateIndex.get(templateId);
            if (index === undefined) return [];
            const template = templates[index];
            const reason = needReason(row, template);
            const size = needSize(row, template);
            if (reason === null || size === null) return [];
            return [
                {
                    templateIndex: index,
                    template,
                    size,
                    memberName,
                    reason,
                    notes: row.answer.notes.trim(),
                },
            ];
        });
    });

    return needs.toSorted(
        (a, b) =>
            a.templateIndex - b.templateIndex ||
            collator.compare(a.size, b.size) ||
            collator.compare(a.memberName, b.memberName),
    );
}

/** The extra rows of kind `need`, by member. */
function listExtras({ requests }: I3AuditNeedsInput): I3AuditExtraNeed[] {
    return requests
        .flatMap(({ memberName, submittedData }) =>
            submittedData.extras
                .filter((extra) => extra.kind === "need")
                .map((extra) => ({
                    memberName,
                    item: extra.item.trim(),
                    size: extra.size.trim() || NO_SIZE,
                    notes: extra.notes.trim(),
                })),
        )
        .toSorted((a, b) => collator.compare(a.memberName, b.memberName));
}

/**
 * The needs grouped by template (in the campaign's stored order), then size, each
 * group with its count and members; and the needs not on the list.
 */
export function buildNeedsReport(input: I3AuditNeedsInput): I3AuditNeedsReport {
    const groups: I3AuditNeedsGroup[] = [];
    for (const need of listNeeds(input)) {
        const last = groups.at(-1);
        if (last && last.templateId === need.template.id && last.size === need.size) {
            last.count++;
            last.members.push(need.memberName);
        } else {
            groups.push({
                templateId: need.template.id,
                templateName: need.template.name,
                category: need.template.category,
                size: need.size,
                count: 1,
                members: [need.memberName],
            });
        }
    }
    return { groups, extras: listExtras(input) };
}

/** The reason the CSV gives a need for an item that isn't on the list. */
export const NOT_ON_LIST = "Not on the list";

/**
 * The needs report as one CSV file: a row per need (not per group), in the report's order, then
 * the needs not on the list, with the item in the template column and `NOT_ON_LIST` as reason.
 */
export function needsReportCsv(input: I3AuditNeedsInput): string {
    const header = ["Template", "Size", "Member", "Reason", "Notes"];
    const rows = [
        ...listNeeds(input).map((need) => [
            need.template.name,
            need.size,
            need.memberName,
            need.reason,
            need.notes,
        ]),
        ...listExtras(input).map((extra) => [
            extra.item,
            extra.size,
            extra.memberName,
            NOT_ON_LIST,
            extra.notes,
        ]),
    ];
    return [header, ...rows].map((cells) => cells.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
