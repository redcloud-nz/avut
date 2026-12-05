/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { Item } from "@/components/ui/item";
import type { I3AuditRequestStatus } from "@/lib/schemas/i3-audit";

/**
 * The tiles, and the statuses each one counts. Every status is in one. An `optional` tile shows only
 * while someone is in it, or the table is filtered to it.
 */
const TILES: { label: string; statuses: I3AuditRequestStatus[]; optional?: boolean }[] = [
    { label: "Not started", statuses: ["Unsent", "Sent"] },
    { label: "In progress", statuses: ["Opened", "WithOfficer", "Editing"] },
    { label: "Submitted", statuses: ["Submitted"] },
    { label: "Needs attention", statuses: ["Failed", "NoEmail"], optional: true },
    { label: "Withdrawn", statuses: ["Withdrawn"], optional: true },
];

/**
 * An audit campaign's members by how far along they are, above the members table. A tile filters the
 * table to its statuses; the active tile clears the filter again. The table's rows and its Status
 * filter have the exact statuses.
 */
export function D4HI3Module_AuditCampaign_StatusStrip({
    statuses,
    counts,
    filter,
    onFilterChange,
}: {
    /** The statuses this campaign's members can have (`campaignStatuses`). */
    statuses: readonly I3AuditRequestStatus[];
    counts: Record<I3AuditRequestStatus, number>;
    /** The statuses the table is filtered to. Empty when it isn't. */
    filter: readonly I3AuditRequestStatus[];
    onFilterChange: (statuses: I3AuditRequestStatus[]) => void;
}) {
    const tiles = TILES.map((tile) => {
        const own = tile.statuses.filter((status) => statuses.includes(status));
        return {
            ...tile,
            statuses: own,
            count: own.reduce((sum, status) => sum + counts[status], 0),
            active:
                own.length > 0 &&
                own.length === filter.length &&
                own.every((status) => filter.includes(status)),
        };
    }).filter((tile) => !tile.optional || tile.count > 0 || tile.active);

    return (
        <div className="grid grid-cols-2 gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
            {tiles.map(({ label, statuses: own, count, active }) => (
                <Item key={label} variant="outline" data-active={active ? "" : undefined} asChild>
                    <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => onFilterChange(active ? [] : own)}
                    >
                        <div className="flex flex-col items-start gap-1">
                            <span className="text-2xl font-semibold tabular-nums">{count}</span>
                            <span className="text-sm text-muted-foreground group-data-active/item:text-selected-foreground">
                                {label}
                            </span>
                        </div>
                    </button>
                </Item>
            ))}
        </div>
    );
}
