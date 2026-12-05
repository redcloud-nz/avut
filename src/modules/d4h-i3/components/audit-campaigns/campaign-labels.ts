/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { ComponentProps } from "react";

import type { Badge } from "@/components/ui/badge";
import type { I3AuditDifferenceKind, I3AuditFix } from "@/lib/i3-audit-differences";
import type { I3Auditor, I3AuditRequestStatus } from "@/lib/schemas/i3-audit";

/**
 * How the admin pages name a request's status (see `statusLabel`), in precedence order (Withdrawn
 * first, Not sent last), which is also the order the status strip and the Status filter list them
 * in. `Sent` includes a send not yet confirmed.
 */
const STATUS_LABELS: Record<I3AuditRequestStatus, string> = {
    Withdrawn: "Withdrawn",
    Submitted: "Submitted",
    Editing: "Editing",
    WithOfficer: "With officer",
    Opened: "Opened",
    Failed: "Failed",
    NoEmail: "No email",
    Sent: "Sent",
    Unsent: "Not sent",
};

/** Every status, in `STATUS_LABELS` order. */
export const STATUS_ORDER = Object.keys(STATUS_LABELS) as I3AuditRequestStatus[];

/** A request's status, as its campaign names it: an `Officer` campaign sends nothing. */
export function statusLabel(status: I3AuditRequestStatus, auditor: I3Auditor): string {
    return auditor === "Officer" && status === "Unsent" ? "Not started" : STATUS_LABELS[status];
}

/** The statuses of an `Officer` campaign's members, who are never emailed. */
const OFFICER_STATUSES: readonly I3AuditRequestStatus[] = [
    "Withdrawn",
    "Submitted",
    "Editing",
    "WithOfficer",
    "Unsent",
];

/**
 * The statuses a campaign's members can have, in `STATUS_ORDER`. In a `Member` campaign, only a
 * Draft's are `Unsent`, and only a sent one's can be taken over.
 */
export function campaignStatuses(auditor: I3Auditor, isDraft: boolean): I3AuditRequestStatus[] {
    if (auditor === "Officer") {
        return STATUS_ORDER.filter((status) => OFFICER_STATUSES.includes(status));
    }
    return STATUS_ORDER.filter((status) => status !== (isDraft ? "WithOfficer" : "Unsent"));
}

/** The badge each status renders as. */
export const STATUS_BADGES: Record<I3AuditRequestStatus, ComponentProps<typeof Badge>["variant"]> =
    {
        Withdrawn: "outline",
        Submitted: "success-outline",
        Editing: "info-outline",
        WithOfficer: "info-outline",
        Opened: "info-outline",
        Failed: "destructive-outline",
        NoEmail: "warning-outline",
        Sent: "outline",
        Unsent: "outline",
    };

/**
 * How many of a campaign's members have submitted, as "2 of 5", or "—" with no members. Withdrawn
 * members count in neither number.
 */
export function describeSubmitted(counts: Record<I3AuditRequestStatus, number>): string {
    const members = Object.values(counts).reduce((sum, count) => sum + count, 0) - counts.Withdrawn;
    return members > 0 ? `${counts.Submitted} of ${members}` : "—";
}

/** How the differences page names each kind of difference from D4H. */
export const DIFFERENCE_KIND_LABELS: Record<I3AuditDifferenceKind, string> = {
    NotHeld: "Doesn't have it",
    Serial: "Serial",
    Variant: "Brand/model",
    Unrecorded: "Not in D4H",
    Gone: "No longer issued",
    Unlinked: "Not compared",
};

/** What applying a fix does, as "Mark LOST in D4H" or "Queue task: set serial to X". */
export function describeFix(fix: I3AuditFix): string {
    switch (fix.type) {
        case "patch-lost":
            return "Mark LOST in D4H";
        case "create": {
            const details = [
                fix.variant && `${fix.variant.brandTitle} ${fix.variant.modelTitle}`,
                fix.serial !== null && `serial ${fix.serial}`,
            ].filter((part): part is string => typeof part === "string");
            return details.length > 0 ? `Create in D4H (${details.join(", ")})` : "Create in D4H";
        }
        case "task":
            switch (fix.taskKind) {
                case "MarkLost":
                    return "Queue task: mark LOST";
                case "SetSerial":
                    return `Queue task: set serial to ${fix.serial}`;
                case "SetVariant":
                    return `Queue task: set brand/model to ${fix.brand} ${fix.model}`;
            }
    }
}

/**
 * "3 sent, 1 failed, 1 with no email, 2 not sent (campaign archived or deleted)", leaving out the
 * zero counts (but never empty).
 */
export function describeSendOutcome({
    sent,
    failed,
    noEmail,
    inactive,
}: {
    sent: number;
    failed: number;
    noEmail: number;
    inactive: number;
}): string {
    const parts = [
        sent > 0 && `${sent} sent`,
        failed > 0 && `${failed} failed`,
        noEmail > 0 && `${noEmail} with no email`,
        inactive > 0 && `${inactive} not sent (campaign archived or deleted)`,
    ].filter((part): part is string => typeof part === "string");
    return parts.length > 0 ? parts.join(", ") : "nothing sent";
}
