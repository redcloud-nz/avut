/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ComponentProps, useEffect } from "react";
import { toast } from "sonner";

import { useMutation } from "@tanstack/react-query";

import { i3AuditCampaignsEffects } from "@/client/i3-audit-campaigns-effects";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { MutationButton } from "@/components/ui/button";
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import type { I3AuditId, I3AuditRequestId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

type RemoveRequest = {
    id: I3AuditRequestId;
    memberName: string;
    sentAt: Date | null;
    openedAt: Date | null;
    /** Set and cleared with the link's token, so null means no `Pending` link may have gone out. */
    expiresAt: Date | null;
    auditId: I3AuditId | null;
    officer: { name: string } | null;
    formSaved: boolean;
};

/**
 * Whether removing the member will delete their request rather than withdraw them: the server's
 * `isUntouched` (decision 10 of the no-Draft plan), read from the page's summary. Only a
 * prediction for the dialog's text: the server decides again under its lock, and the toast reports
 * what it did.
 */
function willDelete(request: RemoveRequest): boolean {
    return (
        request.sentAt === null &&
        request.openedAt === null &&
        request.expiresAt === null &&
        request.auditId === null &&
        request.officer === null &&
        !request.formSaved
    );
}

/**
 * `?action=remove&requestId=…`: take a member off the campaign. One who was never emailed and has
 * no answers has their request deleted; anyone else is withdrawn, their link stops working, and
 * their answers are kept. Host-driven: the campaign's page owns both params, resolves the request,
 * and only offers this for a member who isn't withdrawn.
 */
export function D4HI3Module_RemoveAuditRequest_Dialog({
    request,
    ...props
}: ComponentProps<typeof AlertDialog> & { request: RemoveRequest }) {
    const logger = useLogger("I3", "RemoveAuditRequest");
    const organization = useOrganization();
    const returnFocus = useReturnFocus();

    const mutation = useMutation(
        trpc.i3AuditCampaigns.removeRequest.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.removeRequest },
            onError(error) {
                logger.error("Failed to remove audit member", error);
                toast.error(`Failed to remove member: ${error.message}`);
            },
            onSuccess({ outcome }) {
                toast.success(
                    outcome === "Removed" ? (
                        <>
                            <ObjectName>{request.memberName}</ObjectName> removed.
                        </>
                    ) : (
                        <>
                            <ObjectName>{request.memberName}</ObjectName> withdrawn. Their answers
                            are kept.
                        </>
                    ),
                );
                props.onOpenChange?.(false);
            },
        }),
    );

    useEffect(() => {
        if (props.open) mutation.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [props.open, request.id]);

    return (
        <AlertDialog {...props}>
            <AlertDialogContent {...returnFocus}>
                <AlertDialogHeader>
                    <AlertDialogTitle>Remove member</AlertDialogTitle>
                    <AlertDialogDescription>
                        Take <ObjectName>{request.memberName}</ObjectName> off this campaign.{" "}
                        {willDelete(request)
                            ? "They haven't been emailed, so their request is deleted."
                            : "Their link stops working and their answers are kept; you can add them again."}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <MutationButton
                        type="button"
                        variant="destructive"
                        status={mutation.status}
                        text={{ idle: "Remove", pending: "Removing", success: "Removed" }}
                        onClick={() =>
                            mutation.mutate({
                                organizationId: organization.id,
                                requestId: request.id,
                            })
                        }
                    />
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
