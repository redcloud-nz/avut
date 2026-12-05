/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ComponentProps, useEffect, type RefObject } from "react";
import { toast } from "sonner";

import { useMutation } from "@tanstack/react-query";

import { i3AuditCampaignsEffects } from "@/client/i3-audit-campaigns-effects";
import { trpcErrorCode } from "@/components/errors/describe-error";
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
import { I3_AUDIT_TOKEN_DAYS, type I3AuditCampaignId } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

import { D4HI3Module_AuditCampaign_NoD4H } from "./campaign-d4h-gate";
import { describeSendOutcome } from "./campaign-labels";

type SendCampaign = {
    id: I3AuditCampaignId;
    name: string;
    /** How many members a send tries: every member of the Draft, `NoEmail` ones included. */
    memberCount: number;
    /** How many of them had no email in D4H when added (they're checked again at send). */
    noEmailCount: number;
};

/**
 * `?action=send`: confirm sending a Draft, then report how many emails went. Each member gets their
 * own link; their name and email are read fresh from D4H first, so one added with no email is sent
 * theirs if D4H has one now. Host-driven:
 * the campaign's page owns the param and keeps this mounted through the send (the campaign stops
 * being a Draft as it succeeds).
 */
export function D4HI3Module_SendAuditCampaign_Dialog({
    campaign,
    returnFocusRef,
    ...props
}: ComponentProps<typeof Dialog> & {
    campaign: SendCampaign;
    /** Where focus goes once the send has taken its button away. */
    returnFocusRef?: RefObject<HTMLElement | null>;
}) {
    const logger = useLogger("I3", "SendAuditCampaign");
    const organization = useOrganization();
    const returnFocus = useReturnFocus(returnFocusRef);

    const mutation = useMutation(
        trpc.i3AuditCampaigns.sendCampaign.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.sendCampaign },
            onError(error) {
                logger.error("Failed to send audit campaign", error);
                // No token: the dialog says so in place of the confirm.
                if (trpcErrorCode(error) !== "PRECONDITION_FAILED") {
                    toast.error(`Failed to send campaign: ${error.message}`);
                }
            },
            onSuccess({ sent, failed, noEmail, inactive }) {
                const outcome = describeSendOutcome({ sent, failed, noEmail, inactive });
                if (failed > 0 || noEmail > 0 || inactive > 0) {
                    toast.warning(
                        <>
                            Sent <ObjectName>{campaign.name}</ObjectName>: {outcome}.
                        </>,
                    );
                } else {
                    toast.success(
                        <>
                            Sent <ObjectName>{campaign.name}</ObjectName>: {outcome}.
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
    }, [props.open]);

    const noToken = mutation.isError && trpcErrorCode(mutation.error) === "PRECONDITION_FAILED";
    const { memberCount, noEmailCount } = campaign;
    const members = `${memberCount} member${memberCount === 1 ? "" : "s"}`;

    return (
        <Dialog {...props}>
            <DialogContent {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>Send campaign</DialogTitle>
                    <DialogDescription>
                        {memberCount === 0 ? (
                            <>
                                <ObjectName>{campaign.name}</ObjectName> has no members yet: add
                                some before sending it.
                            </>
                        ) : (
                            <>
                                Email {members} of <ObjectName>{campaign.name}</ObjectName> their
                                own link.
                            </>
                        )}
                    </DialogDescription>
                </DialogHeader>
                {noToken ? (
                    <D4HI3Module_AuditCampaign_NoD4H />
                ) : (
                    <>
                        <DialogBody className="flex flex-col gap-2 text-sm">
                            <p>
                                Each member&rsquo;s name and email are read fresh from D4H first;
                                anyone without an email there is skipped. Links last{" "}
                                {I3_AUDIT_TOKEN_DAYS} days.
                            </p>
                            {noEmailCount > 0 && (
                                <p>
                                    {noEmailCount === memberCount
                                        ? "None of them had an email in D4H when added. Add their emails in D4H first: if it still has none, the campaign can't be sent."
                                        : `${noEmailCount} of them had no email in D4H when added; they're sent theirs if D4H has one now.`}
                                </p>
                            )}
                            <p>
                                Once it&rsquo;s sent the campaign is no longer a Draft: members you
                                add later are emailed straight away, and members can be withdrawn
                                but not removed.
                            </p>
                        </DialogBody>
                        <DialogFooter>
                            <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                            <MutationButton
                                type="button"
                                status={mutation.status}
                                disabled={memberCount === 0}
                                text={{
                                    idle: `Send to ${memberCount}`,
                                    pending: "Sending",
                                    success: "Sent",
                                }}
                                onClick={() =>
                                    mutation.mutate({
                                        organizationId: organization.id,
                                        campaignId: campaign.id,
                                    })
                                }
                            />
                        </DialogFooter>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
}
