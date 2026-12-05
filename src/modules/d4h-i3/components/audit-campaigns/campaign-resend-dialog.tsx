/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ComponentProps, useEffect, useState } from "react";
import { toast } from "sonner";

import { useMutation } from "@tanstack/react-query";

import { i3AuditCampaignsEffects } from "@/client/i3-audit-campaigns-effects";
import { MutationButton } from "@/components/ui/button";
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
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { I3_AUDIT_TOKEN_DAYS, type I3AuditRequestId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

type ResendRequest = {
    id: I3AuditRequestId;
    memberName: string;
    email: string | null;
    /** Null until they've been sent their link: the dialog sends it rather than resending. */
    sentAt: Date | null;
    /** Set while a link is live, `Pending` included: a send that started may already have gone. */
    expiresAt: Date | null;
    formStatus: string;
    /** The officer who took over the form, if any; still set once they've submitted it. */
    officer: { name: string } | null;
};

/**
 * Whether the member may already have a link: sent, or a send that started (`Pending`, its token
 * written) but never confirmed. Such a member is resent, not sent: their old link stops working.
 */
export function hasLink(request: { sentAt: Date | null; expiresAt: Date | null }): boolean {
    return request.sentAt !== null || request.expiresAt !== null;
}

/**
 * `?action=resend&requestId=…`: email a member their link (Send, decision 12 of the no-Draft plan),
 * or a new one (Resend), as `sentAt` says. A link they already have stops working; their answers so
 * far are kept. A form an officer has taken over goes back to the member. Host-driven: the audit
 * campaign's page owns both params, resolves the request, and doesn't render this for a member with
 * no email or a withdrawn one.
 */
export function D4HI3Module_ResendAudit_Dialog({
    request,
    ...props
}: ComponentProps<typeof Dialog> & { request: ResendRequest }) {
    const logger = useLogger("I3", "ResendAuditRequest");
    const organization = useOrganization();
    const returnFocus = useReturnFocus();
    const { officer } = request;
    // Held from before the send, so the dialog doesn't turn into Resend as it closes on the
    // refetch that sets `sentAt`. The host keys the dialog by request, so it starts fresh per member.
    const [isFirstSend] = useState(!hasLink(request));

    const mutation = useMutation(
        trpc.i3AuditCampaigns.resendRequest.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.resendRequest },
            onError(error) {
                logger.error("Failed to resend audit", error);
                toast.error(`Failed to resend audit: ${error.message}`);
            },
            onSuccess({ deliveryStatus }) {
                if (deliveryStatus === "Sent") {
                    toast.success(
                        <>
                            {isFirstSend ? "Link" : "New link"} sent to{" "}
                            <ObjectName>{request.memberName}</ObjectName>.
                        </>,
                    );
                } else {
                    toast.error(
                        <>
                            The email to <ObjectName>{request.memberName}</ObjectName> didn&rsquo;t
                            send.{isFirstSend ? "" : " Their old link no longer works;"} Try again.
                        </>,
                    );
                }
                props.onOpenChange?.(false);
            },
        }),
    );
    useEffect(() => {
        if (props.open) mutation.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [props.open, request.id]);

    return (
        <Dialog {...props}>
            <DialogContent {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>{isFirstSend ? "Send audit" : "Resend audit"}</DialogTitle>
                    <DialogDescription>
                        Email <ObjectName>{request.memberName}</ObjectName>{" "}
                        {isFirstSend ? "their link" : "a new link"}
                        {request.email ? ` at ${request.email}` : ""}.
                    </DialogDescription>
                </DialogHeader>
                <DialogBody className="text-sm">
                    {officer ? (
                        <p>
                            {request.formStatus === "Draft"
                                ? `${officer.name} is filling this audit in. ${isFirstSend ? "Sending" : "Resending"} takes it back from them, so they can't save or submit it any more.`
                                : `${officer.name} submitted this audit. ${isFirstSend ? "Sending" : "Resending"} takes it back from them, so ${request.memberName} can change the answers.`}{" "}
                            The answers so far are kept, and the new link lasts{" "}
                            {I3_AUDIT_TOKEN_DAYS} days.
                        </p>
                    ) : isFirstSend ? (
                        <p>
                            The link lasts {I3_AUDIT_TOKEN_DAYS} days. Anything already answered on
                            their form is kept.
                        </p>
                    ) : (
                        <p>
                            The link they already have stops working, and the new one lasts{" "}
                            {I3_AUDIT_TOKEN_DAYS} days. Anything they&rsquo;ve answered so far is
                            kept.
                        </p>
                    )}
                </DialogBody>
                <DialogFooter>
                    <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                    <MutationButton
                        type="button"
                        status={mutation.status}
                        text={{
                            idle: isFirstSend ? "Send" : "Resend",
                            pending: "Sending",
                            success: "Sent",
                        }}
                        onClick={() =>
                            mutation.mutate({
                                organizationId: organization.id,
                                requestId: request.id,
                            })
                        }
                    />
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
