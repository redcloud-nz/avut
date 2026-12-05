/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";
import { ComponentProps, RefObject, useEffect } from "react";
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
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type { I3AuditCampaignId, I3Auditor } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

/**
 * `?action=delete`: move a sent campaign (Active or Archived) to the Rubbish bin, then go back to
 * the list. Its links stop working; its members are kept until it's purged.
 * Host-driven: the campaign's page owns the param and only offers this on a sent campaign that
 * isn't deleted and has no submitted audits.
 */
export function D4HI3Module_DeleteAuditCampaign_Dialog({
    campaign,
    returnFocusRef,
    ...props
}: ComponentProps<typeof AlertDialog> & {
    campaign: { id: I3AuditCampaignId; name: string; auditor: I3Auditor };
    /** The record card's ⋮, for focus to return to on Cancel once the Delete item has gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
}) {
    const logger = useLogger("I3", "DeleteAuditCampaign");
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const router = useRouter();
    const returnFocus = useReturnFocus(returnFocusRef);

    const mutation = useMutation(
        trpc.i3AuditCampaigns.deleteCampaign.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.deleteCampaign, navigates: true },
            onError(error) {
                logger.error("Failed to delete audit campaign", error);
                toast.error(`Failed to delete campaign: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        Campaign <ObjectName>{campaign.name}</ObjectName> moved to the Rubbish bin.
                    </>,
                );
                router.push(
                    scopedRoute(
                        {
                            organization: "/orgs/[slug]/d4h-i3/audit-campaigns",
                            team: "/teams/[slug]/d4h-i3/audit-campaigns",
                        },
                        {},
                    ),
                );
            },
        }),
    );

    useEffect(() => {
        if (props.open) mutation.reset();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [props.open]);

    return (
        <AlertDialog {...props}>
            <AlertDialogContent {...returnFocus}>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete campaign</AlertDialogTitle>
                    <AlertDialogDescription>
                        Move <ObjectName>{campaign.name}</ObjectName> to the Rubbish bin.{" "}
                        {campaign.auditor === "Member" && "Its links stop working at once. "}
                        Its members and answers are kept, and it can be recovered from the Rubbish
                        bin until it&rsquo;s purged.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <MutationButton
                        type="button"
                        variant="destructive"
                        status={mutation.status}
                        text={{ idle: "Delete", pending: "Deleting", success: "Deleted" }}
                        onClick={() =>
                            mutation.mutate({
                                organizationId: organization.id,
                                campaignId: campaign.id,
                            })
                        }
                    />
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
