/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { useEffect, useId, useState } from "react";

import { useIsMutating } from "@tanstack/react-query";

import { I3AuditLink } from "@/components/entity-links/i3-audit-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import type { I3AuditDifference, I3AuditDifferences } from "@/lib/i3-audit-differences";
import type { I3AuditId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

import { D4HI3Module_ApplyAuditFixes_Dialog } from "../audit-campaigns/apply-fixes-dialog";
import { describeFix, DIFFERENCE_KIND_LABELS } from "../audit-campaigns/campaign-labels";

type Member = I3AuditDifferences["members"][number];

export const NOT_IN_TEAM = "No longer in the D4H team";

/**
 * Audits' differences from D4H: what the caller's token can't fix, then a card for each member
 * with differences. Members whose answer matches D4H get no card, so the host says so.
 *
 * Hosts `?action=apply&auditId=…`; the selection lives here, per audit, and the dialog gets the
 * differences selected when Apply was pressed. A reload loses the selection, so the param it
 * strands is cleared. Without `canApply` the differences are shown read-only: no selection and no
 * Apply.
 */
export function D4HI3Module_AuditDifferences({
    differences: { members, permissions },
    canApply,
    linkMembers = false,
}: {
    differences: I3AuditDifferences;
    canApply: boolean;
    /** Links each member's name to their audit. Off on the audit's own page. */
    linkMembers?: boolean;
}) {
    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["apply"] as const));
    const [auditId, setAuditId] = useQueryState("auditId", parseAsString);

    /** Per audit id, the selected difference keys. */
    const [selected, setSelected] = useState<Record<string, readonly string[]>>({});
    /**
     * What the open (or last opened) apply dialog confirms. Kept after an apply (marked `applied`)
     * so the dialog stays mounted through its close, and a param that comes back to it is stranded.
     */
    const [confirming, setConfirming] = useState<{
        member: { auditId: I3AuditId; memberName: string };
        differences: I3AuditDifference[];
        applied: boolean;
    } | null>(null);

    /** A member's selected differences that are still there and still selectable. */
    function selectedOf(member: Member): I3AuditDifference[] {
        const keys = selected[member.auditId] ?? [];
        return member.differences.filter(
            (difference) => difference.state === "selectable" && keys.includes(difference.key),
        );
    }

    function toggle(member: Member, key: string, checked: boolean) {
        const current = selectedOf(member).map((difference) => difference.key);
        setSelected({
            ...selected,
            [member.auditId]: checked
                ? [...current, key]
                : current.filter((selectedKey) => selectedKey !== key),
        });
    }

    function openApply(member: Member) {
        setConfirming({
            member: { auditId: member.auditId, memberName: member.memberName },
            differences: selectedOf(member),
            applied: false,
        });
        void setAuditId(member.auditId, { history: "push" });
        void setAction("apply", { history: "push" });
    }
    function closeApply() {
        void setAction(null, { history: "replace" });
        void setAuditId(null, { history: "replace" });
    }

    // Opened with nothing confirmed (a reload, a pasted link, Forward after an apply), or when
    // fixes can't be applied: clear it.
    const strandedAction =
        action === "apply" &&
        (!canApply ||
            confirming === null ||
            confirming.applied ||
            confirming.member.auditId !== auditId);
    useEffect(() => {
        if (strandedAction) closeApply();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- runs when the param becomes stranded
    }, [strandedAction]);

    return (
        <>
            {(!permissions.update || !permissions.create) && (
                <Alert variant="info">
                    <AlertTitle>Your D4H token can&rsquo;t make every fix</AlertTitle>
                    <AlertDescription>
                        {!permissions.update && (
                            <p>
                                Without Equipment UPDATE on this team, an item a member says they
                                don&rsquo;t have is queued as a task to mark it LOST, rather than
                                marked LOST in D4H.
                            </p>
                        )}
                        {!permissions.create && (
                            <p>
                                Without Equipment CREATE on this team, an item a member has that D4H
                                doesn&rsquo;t record can&rsquo;t be created.
                            </p>
                        )}
                    </AlertDescription>
                </Alert>
            )}

            {members
                .filter((member) => member.differences.length > 0)
                .map((member) => (
                    <MemberCard
                        key={member.auditId}
                        member={member}
                        canApply={canApply}
                        linkMember={linkMembers}
                        selected={selectedOf(member)}
                        onToggle={(key, checked) => toggle(member, key, checked)}
                        onApply={() => openApply(member)}
                    />
                ))}

            {confirming && (
                <D4HI3Module_ApplyAuditFixes_Dialog
                    member={confirming.member}
                    differences={confirming.differences}
                    onApplied={() => {
                        setSelected({ ...selected, [confirming.member.auditId]: [] });
                        setConfirming({ ...confirming, applied: true });
                    }}
                    open={
                        action === "apply" &&
                        canApply &&
                        auditId === confirming.member.auditId &&
                        !confirming.applied
                    }
                    onOpenChange={(open) => (open ? undefined : closeApply())}
                />
            )}
        </>
    );
}

/**
 * One member's differences, each with what applying it would do, and their Apply button. Without
 * `canApply`, just the differences: no checkboxes and no Apply.
 */
function MemberCard({
    member,
    canApply,
    linkMember,
    selected,
    onToggle,
    onApply,
}: {
    member: Member;
    canApply: boolean;
    linkMember: boolean;
    selected: readonly I3AuditDifference[];
    onToggle: (key: string, checked: boolean) => void;
    onApply: () => void;
}) {
    const idPrefix = useId();
    const applying =
        useIsMutating({
            mutationKey: trpc.i3Audits.applyFixes.mutationKey(),
            predicate: (mutation) =>
                (mutation.state.variables as { auditId?: string } | undefined)?.auditId ===
                member.auditId,
        }) > 0;
    const selectedKeys = selected.map((difference) => difference.key);

    return (
        <Card>
            <CardHeader>
                <CardTitle>
                    {linkMember ? (
                        <I3AuditLink
                            audit={{ id: member.auditId, memberName: member.memberName }}
                        />
                    ) : (
                        member.memberName
                    )}
                </CardTitle>
                {!member.inTeam && <CardDescription>{NOT_IN_TEAM}</CardDescription>}
            </CardHeader>
            <CardContent>
                <ul className="flex flex-col gap-3">
                    {member.differences.map((difference) => {
                        const checkboxId = `${idPrefix}-${difference.key}`;
                        return (
                            <li key={difference.key} className="flex items-start gap-3">
                                {canApply && (
                                    <Checkbox
                                        id={checkboxId}
                                        className="mt-0.5"
                                        checked={selectedKeys.includes(difference.key)}
                                        disabled={difference.state !== "selectable"}
                                        onCheckedChange={(checked) =>
                                            onToggle(difference.key, checked === true)
                                        }
                                        aria-label={
                                            difference.state === "selectable"
                                                ? undefined
                                                : `${difference.label}: ${outcomeOf(difference)}`
                                        }
                                    />
                                )}
                                <div className="flex min-w-0 grow flex-col gap-1 text-sm sm:flex-row sm:justify-between sm:gap-4">
                                    <label
                                        htmlFor={canApply ? checkboxId : undefined}
                                        className="flex flex-col gap-0.5"
                                    >
                                        <span className="flex flex-wrap items-center gap-2 font-medium">
                                            {difference.label}
                                            <Badge variant="outline">
                                                {DIFFERENCE_KIND_LABELS[difference.kind]}
                                            </Badge>
                                        </span>
                                        <span className="text-muted-foreground">
                                            {difference.detail}
                                        </span>
                                    </label>
                                    <Outcome difference={difference} />
                                </div>
                            </li>
                        );
                    })}
                </ul>
            </CardContent>
            {canApply && (
                <CardFooter className="justify-end">
                    <Button disabled={selected.length === 0 || applying} onClick={onApply}>
                        Apply selected ({selected.length})
                    </Button>
                </CardFooter>
            )}
        </Card>
    );
}

/** What a difference's state means for it: its fix, Queued, why not, or information only. */
function outcomeOf(difference: I3AuditDifference): string {
    switch (difference.state) {
        case "selectable":
            return difference.fix ? describeFix(difference.fix) : "";
        case "queued":
            return "Queued";
        case "unavailable":
            return difference.reason ?? "Can't be applied";
        case "info":
            return difference.reason ?? "Information only";
    }
}

function Outcome({ difference }: { difference: I3AuditDifference }) {
    const text = outcomeOf(difference);
    switch (difference.state) {
        case "selectable":
            return <span className="shrink-0 sm:text-right">{text}</span>;
        case "queued":
            return (
                <span className="shrink-0">
                    <Badge variant="info-outline">{text}</Badge>
                </span>
            );
        case "unavailable":
            return <span className="shrink-0 text-warning-foreground sm:text-right">{text}</span>;
        case "info":
            return <span className="shrink-0 text-muted-foreground sm:text-right">{text}</span>;
    }
}
