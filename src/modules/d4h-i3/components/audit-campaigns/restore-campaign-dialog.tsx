/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ComponentProps, RefObject, useEffect } from "react";
import { toast } from "sonner";

import { useMutation } from "@tanstack/react-query";

import { i3AuditCampaignsEffects } from "@/client/i3-audit-campaigns-effects";
import { MutationButton } from "@/components/ui/button";
import {
    Dialog,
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
import type { I3AuditCampaignId, I3Auditor } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

/**
 * `?action=restore`: bring an Archived campaign back to Active. Its links that haven't expired
 * work again. Host-driven: the campaign's page owns the param and only offers this on an Archived
 * campaign. A state-transition confirm, so a plain `Dialog`.
 */
export function D4HI3Module_RestoreAuditCampaign_Dialog({
    campaign,
    returnFocusRef,
    ...props
}: ComponentProps<typeof Dialog> & {
    campaign: { id: I3AuditCampaignId; name: string; auditor: I3Auditor };
    /** The record card's ⋮, for focus to return to once the Restore item has gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
}) {
    const logger = useLogger("I3", "RestoreAuditCampaign");
    const organization = useOrganization();
    const returnFocus = useReturnFocus(returnFocusRef);

    const mutation = useMutation(
        trpc.i3AuditCampaigns.restoreCampaign.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.restoreCampaign },
            onError(error) {
                logger.error("Failed to restore audit campaign", error);
                toast.error(`Failed to restore campaign: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        Campaign <ObjectName>{campaign.name}</ObjectName> restored.
                    </>,
                );
                props.onOpenChange?.(false);
            },
        }),
    );

    useEffect(() => {
        if (props.open) mutation.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [props.open]);

    return (
        <Dialog {...props}>
            <DialogContent {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>Restore campaign</DialogTitle>
                    <DialogDescription>
                        Restore <ObjectName>{campaign.name}</ObjectName> to Active.{" "}
                        {campaign.auditor === "Member"
                            ? "Its members' links that haven't expired work again."
                            : "Its audits can be filled in again."}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                    <MutationButton
                        type="button"
                        status={mutation.status}
                        text={{ idle: "Restore", pending: "Restoring", success: "Restored" }}
                        onClick={() =>
                            mutation.mutate({
                                organizationId: organization.id,
                                campaignId: campaign.id,
                            })
                        }
                    />
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
