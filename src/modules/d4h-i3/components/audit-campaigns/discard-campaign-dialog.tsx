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
import type { I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

/**
 * `?action=discard`: delete a Draft with its members, then go back to the list. Host-driven: the
 * campaign's page owns the param and only offers this, from the record card's ⋮, on a Draft.
 */
export function D4HI3Module_DiscardAuditCampaign_Dialog({
    campaign,
    returnFocusRef,
    ...props
}: ComponentProps<typeof AlertDialog> & {
    campaign: { id: I3AuditCampaignId; name: string };
    /** The record card's ⋮, for focus to return to on Cancel once the Discard item has gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
}) {
    const logger = useLogger("I3", "DiscardAuditCampaign");
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const router = useRouter();
    const returnFocus = useReturnFocus(returnFocusRef);

    const mutation = useMutation(
        trpc.i3AuditCampaigns.discardCampaign.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.discardCampaign, navigates: true },
            onError(error) {
                logger.error("Failed to discard audit campaign", error);
                toast.error(`Failed to discard draft: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        Draft <ObjectName>{campaign.name}</ObjectName> discarded.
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
                    <AlertDialogTitle>Discard draft</AlertDialogTitle>
                    <AlertDialogDescription>
                        Delete <ObjectName>{campaign.name}</ObjectName> and its members. Nobody has
                        been emailed yet. This can&rsquo;t be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <MutationButton
                        type="button"
                        variant="destructive"
                        status={mutation.status}
                        text={{ idle: "Discard", pending: "Discarding", success: "Discarded" }}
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
