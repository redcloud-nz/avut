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
 * `?action=archive`: archive a sent, Active campaign. It turns read-only, drops out of the list's
 * default Active filter, and its links stop working; restoring brings them back. Host-driven: the
 * campaign's page owns the param and only offers this on a sent Active campaign. A
 * state-transition confirm, so a plain `Dialog`.
 */
export function D4HI3Module_ArchiveAuditCampaign_Dialog({
    campaign,
    returnFocusRef,
    ...props
}: ComponentProps<typeof Dialog> & {
    campaign: { id: I3AuditCampaignId; name: string; auditor: I3Auditor };
    /** The record card's ⋮, for focus to return to once the Archive item has gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
}) {
    const logger = useLogger("I3", "ArchiveAuditCampaign");
    const organization = useOrganization();
    const returnFocus = useReturnFocus(returnFocusRef);

    const mutation = useMutation(
        trpc.i3AuditCampaigns.archiveCampaign.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.archiveCampaign },
            onError(error) {
                logger.error("Failed to archive audit campaign", error);
                toast.error(`Failed to archive campaign: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        Campaign <ObjectName>{campaign.name}</ObjectName> archived.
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
                    <DialogTitle>Archive campaign</DialogTitle>
                    <DialogDescription>
                        Archive <ObjectName>{campaign.name}</ObjectName>. Its members and answers
                        are kept, but it can&rsquo;t be changed
                        {campaign.auditor === "Member" && " or sent, its links stop working,"} and
                        it drops out of the default Active filter. You can restore it later.
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                    <MutationButton
                        type="button"
                        status={mutation.status}
                        text={{ idle: "Archive", pending: "Archiving", success: "Archived" }}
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
