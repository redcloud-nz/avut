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
import { Protect } from "@/components/protect";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type OrganizationInvitationData } from "@/lib/schemas/organization-invitation";
import { trpc } from "@/trpc/client";

/** Resend and Revoke for a pending invitation, on its row in the Users page's Invitations tab. */
export function AdminModule_Invitation_Menu({
    invitation,
}: {
    invitation: OrganizationInvitationData;
}) {
    const resendMutation = useMutation(
        trpc.invitations.createInvitation.mutationOptions({
            meta: { effects: invitationsEffects.createInvitation },
            onError: (error) => {
                toast.error(`Failed to resend invitation: ${error.message}`);
                console.error("Failed to resend invitation:", error);
            },
            onSuccess: ({ invitation: resentInvitation }) => {
                toast.success(`Invitation resent to ${resentInvitation.email}`);
            },
        }),
    );

    const revokeMutation = useMutation(
        trpc.invitations.cancelInvitation.mutationOptions({
            meta: { effects: invitationsEffects.cancelInvitation },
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
                    <Protect
                        permissions={{ invitation: ["create"] }}
                        render={(allowed) => (
                            <DropdownMenuItem
                                disabled={!allowed}
                                onClick={() => {
                                    if (allowed) {
                                        resendMutation.mutate({
                                            organizationId: invitation.organizationId,
                                            email: invitation.email,
                                            roles: invitation.roles,
                                            resend: true,
                                        });
                                    }
                                }}
                            >
                                <SendIcon /> Resend
                            </DropdownMenuItem>
                        )}
                    />
                    <Protect
                        permissions={{ invitation: ["cancel"] }}
                        render={(allowed) => (
                            <DropdownMenuItem
                                disabled={!allowed}
                                onClick={() => {
                                    if (allowed) {
                                        revokeMutation.mutate({
                                            organizationId: invitation.organizationId,
                                            invitationId: invitation.id,
                                        });
                                    }
                                }}
                                className="text-destructive"
                            >
                                <CircleXIcon /> Revoke
                            </DropdownMenuItem>
                        )}
                    />
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
