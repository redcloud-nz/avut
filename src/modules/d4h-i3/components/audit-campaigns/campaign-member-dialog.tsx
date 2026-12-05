/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";
import { ComponentProps } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { I3Audit_Summary } from "@/components/i3-audit/i3-audit-summary";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    DataItem,
    DataItemDateValue,
    DataItemTitle,
    DataItemValue,
    DataList,
} from "@/components/ui/data-item";
import {
    Dialog,
    DialogBody,
    DialogCloseButton,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { DialogBoundary } from "@/components/ui/dialog-boundary";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type {
    I3AuditId,
    I3Auditor,
    I3AuditRequestId,
    I3AuditRequestStatus,
} from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

import { STATUS_BADGES, statusLabel } from "./campaign-labels";

type MemberRequest = {
    id: I3AuditRequestId;
    memberName: string;
    email: string | null;
    status: I3AuditRequestStatus;
    sentAt: Date | null;
    openedAt: Date | null;
    auditId: I3AuditId | null;
    submittedAt: Date | null;
    withdrawnAt: Date | null;
    expiresAt: Date | null;
    /** The officer holding the form, if any; still set once they've submitted it. */
    officer: { name: string } | null;
};

/** The statuses of a request whose form hasn't been opened. */
const NOT_OPENED: readonly I3AuditRequestStatus[] = ["Unsent", "Sent", "Failed", "NoEmail"];

/**
 * `?action=view-answers&requestId=…`: one member of an audit campaign. Their email, status,
 * timeline (sent, opened, submitted, withdrawn) and link expiry, then what they answered, as the
 * equipment officer reads it: the last submitted answers (kept while a reopened form is edited),
 * or, with nothing submitted yet, the current draft under a "Not submitted yet" note. Links to the
 * member's audit once they've submitted. An `Officer` campaign's leaves out the email and the link.
 * Host-driven: the audit campaign's page owns both params and resolves the request.
 */
export function D4HI3Module_AuditCampaignMember_Dialog({
    auditor,
    request,
    ...props
}: ComponentProps<typeof Dialog> & { auditor: I3Auditor; request: MemberRequest }) {
    const returnFocus = useReturnFocus();

    return (
        <Dialog {...props}>
            <DialogContent size="xl" {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>{request.memberName}</DialogTitle>
                    <DialogDescription>Audit member</DialogDescription>
                </DialogHeader>
                <DialogBoundary>
                    <I3AuditMember_Body auditor={auditor} request={request} />
                </DialogBoundary>
            </DialogContent>
        </Dialog>
    );
}

function I3AuditMember_Body({ auditor, request }: { auditor: I3Auditor; request: MemberRequest }) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const { status, officer } = request;
    const emailsMembers = auditor === "Member";

    const { data: answers } = useSuspenseQuery(
        trpc.i3AuditCampaigns.getRequestAnswers.queryOptions({
            organizationId: organization.id,
            requestId: request.id,
        }),
    );

    const submitted = answers.submittedData;
    // Reopened: the member, or an officer, is changing answers already submitted.
    const editing = submitted !== null && answers.formStatus !== "Submitted";

    return (
        <>
            <DialogBody className="gap-4">
                <DataList>
                    {emailsMembers && (
                        <DataItem inline>
                            <DataItemTitle>Email</DataItemTitle>
                            <DataItemValue>{request.email ?? "—"}</DataItemValue>
                        </DataItem>
                    )}
                    <DataItem inline>
                        <DataItemTitle>Status</DataItemTitle>
                        <DataItemValue>
                            <Badge variant={STATUS_BADGES[status]}>
                                {statusLabel(status, auditor)}
                            </Badge>
                        </DataItemValue>
                    </DataItem>
                    {emailsMembers && (
                        <>
                            <TimelineItem title="Sent" date={request.sentAt} />
                            <TimelineItem title="Opened" date={request.openedAt} />
                        </>
                    )}
                    <TimelineItem title="Submitted" date={request.submittedAt} />
                    {request.withdrawnAt && (
                        <TimelineItem title="Withdrawn" date={request.withdrawnAt} />
                    )}
                    {emailsMembers && (
                        <TimelineItem title="Link Expires" date={request.expiresAt} />
                    )}
                </DataList>
                {submitted === null ? (
                    <Alert variant="info">
                        <AlertTitle>Not submitted yet</AlertTitle>
                        <AlertDescription>
                            {officer
                                ? `${officer.name} has started on it. These are the answers so far.`
                                : !emailsMembers
                                  ? "No one has started on it; this is the pre-filled form."
                                  : NOT_OPENED.includes(status)
                                    ? "They haven't opened it yet; this is the pre-filled form."
                                    : "These are their answers so far."}
                        </AlertDescription>
                    </Alert>
                ) : editing ? (
                    <Alert variant="info">
                        <AlertTitle>Being changed</AlertTitle>
                        <AlertDescription>
                            {officer
                                ? `${officer.name} has reopened the answers to change them. These are the ones last submitted.`
                                : "They've reopened their answers to change them. These are the ones they last submitted."}
                        </AlertDescription>
                    </Alert>
                ) : null}
                <I3Audit_Summary
                    templates={answers.templates}
                    heldItems={answers.heldItems}
                    response={submitted ?? answers.formData}
                    intro={false}
                />
            </DialogBody>
            <DialogFooter>
                {request.auditId && (
                    <Button asChild variant="outline">
                        <Link
                            href={scopedRoute(
                                {
                                    organization: "/orgs/[slug]/d4h-i3/audits/[audit_id]",
                                    team: "/teams/[slug]/d4h-i3/audits/[audit_id]",
                                },
                                { audit_id: request.auditId },
                            )}
                        >
                            View audit
                        </Link>
                    </Button>
                )}
                <DialogCloseButton variant="outline">Close</DialogCloseButton>
            </DialogFooter>
        </>
    );
}

/** One timeline row: the date and how long ago, or "—" while it hasn't happened. */
function TimelineItem({ title, date }: { title: string; date: Date | null }) {
    return (
        <DataItem inline>
            <DataItemTitle>{title}</DataItemTitle>
            {date ? <DataItemDateValue date={date} /> : <DataItemValue>—</DataItemValue>}
        </DataItem>
    );
}
