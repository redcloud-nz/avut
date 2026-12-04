/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { Item } from "@/components/ui/item";
import type { I3Auditor, I3AuditRequestStatus } from "@/lib/schemas/i3-audit";
import { cn } from "@/lib/utils";

import { statusLabel } from "./campaign-labels";

/**
 * An audit campaign's members by status: one count tile per status, above the members table.
 * A tile filters the table to its status; the active tile (the only status filtered on) clears
 * the filter again.
 */
export function D4HI3Module_AuditCampaign_StatusStrip({
    auditor,
    statuses,
    counts,
    activeStatus,
    onSelect,
}: {
    auditor: I3Auditor;
    /** The statuses to show (`campaignStatuses`). */
    statuses: readonly I3AuditRequestStatus[];
    counts: Record<I3AuditRequestStatus, number>;
    /** The status the table is filtered to alone, if any. */
    activeStatus: I3AuditRequestStatus | null;
    /** Called with the status to filter to, or null to clear the filter. */
    onSelect: (status: I3AuditRequestStatus | null) => void;
}) {
    return (
        <div
            className={cn(
                "grid grid-cols-2 gap-2",
                auditor === "Officer" ? "sm:grid-cols-5" : "sm:grid-cols-4 md:grid-cols-8",
            )}
        >
            {statuses.map((status) => {
                const active = status === activeStatus;
                return (
                    <Item
                        key={status}
                        variant="outline"
                        data-active={active ? "" : undefined}
                        asChild
                    >
                        <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSelect(active ? null : status)}
                        >
                            <div className="flex flex-col items-start gap-1">
                                <span className="text-2xl font-semibold tabular-nums">
                                    {counts[status]}
                                </span>
                                <span className="text-sm text-muted-foreground group-data-active/item:text-selected-foreground">
                                    {statusLabel(status, auditor)}
                                </span>
                            </div>
                        </button>
                    </Item>
                );
            })}
        </div>
    );
}
