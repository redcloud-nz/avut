/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { CircleXIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";

import { useMutation } from "@tanstack/react-query";

import { invitationsEffects } from "@/client/invitations-effects";
import { DropdownMenuTriggerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTeam } from "@/hooks/use-team";
import { type OrganizationInvitationData } from "@/lib/schemas/organization-invitation";
import { trpc } from "@/trpc/client";

/**
 * Resend and Revoke for one of the team's pending invitations, on its row in the Users page's
 * Invitations tab. Both take `member: ["update"]`, as does the tab.
 */
export function TeamAdmin_Invitation_Menu({
    invitation,
}: {
    invitation: OrganizationInvitationData;
}) {
    const { id: teamId } = useTeam();
    const ids = { organizationId: invitation.organizationId, teamId, invitationId: invitation.id };

    const resendMutation = useMutation(
        trpc.invitations.resendTeamInvitation.mutationOptions({
            meta: { effects: invitationsEffects.resendTeamInvitation },
            onError: (error) => {
                toast.error(`Failed to resend invitation: ${error.message}`);
                console.error("Failed to resend invitation:", error);
            },
            onSuccess: () => {
                toast.success(`Invitation resent to ${invitation.email}`);
            },
        }),
    );

    const revokeMutation = useMutation(
        trpc.invitations.cancelTeamInvitation.mutationOptions({
            meta: { effects: invitationsEffects.cancelTeamInvitation },
            onError: (error) => {
                toast.error(`Failed to revoke invitation: ${error.message}`);
                console.error("Failed to revoke invitation:", error);
            },
            onSuccess: () => {
                toast.success(`Invitation revoked for ${invitation.email}`);
            },
        }),
    );

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={`Actions for ${invitation.email}`}>
                    <DropdownMenuTriggerIcon />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => resendMutation.mutate(ids)}>
                        <SendIcon /> Resend
                    </DropdownMenuItem>
                    <DropdownMenuItem
                        onClick={() => revokeMutation.mutate(ids)}
                        className="text-destructive"
                    >
                        <CircleXIcon /> Revoke
                    </DropdownMenuItem>
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
