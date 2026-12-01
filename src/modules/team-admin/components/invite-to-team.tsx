/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { RefObject, useEffect, useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";

import { invitationsEffects } from "@/client/invitations-effects";
import { MutationButton } from "@/components/ui/button";
import {
    Dialog,
    DialogBody,
    DialogCloseButton,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogProps,
    DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ObjectName } from "@/components/ui/typography";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { TeamData } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

type InviteToTeamProps = DialogProps & {
    team: TeamData;
    /** Where focus goes on close when the control that opened the dialog is gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Invites someone into a team by email (`?action=invite`). Someone new to the organization gets
 * an invitation to join it as a member, with access to the team once they accept. Someone already
 * in it gets access straight away, and an email saying so. Host-driven: the team's Invitations
 * list owns the param.
 */
export function TeamAdmin_InviteToTeam_Dialog({
    team,
    returnFocusRef,
    ...props
}: InviteToTeamProps) {
    const organization = useOrganization();
    const returnFocus = useReturnFocus(returnFocusRef);

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(z.object({ email: z.email("Please enter a valid email address") })),
        defaultValues: { email: "" },
    });

    const mutation = useMutation(
        trpc.invitations.createTeamInvitation.mutationOptions({
            meta: { effects: invitationsEffects.createTeamInvitation },
            onError(error) {
                console.error("Failed to invite to team:", error);
                toast.error(`Failed to invite: ${error.message}`);
            },
            onSuccess(result, vars) {
                if (result.kind === "invited") {
                    toast.success(`Invitation sent to ${result.email}`);
                } else if (result.emailSent) {
                    toast.success(
                        <>
                            {vars.email} is already in <ObjectName>{organization.name}</ObjectName>,
                            so they now have access to <ObjectName>{team.name}</ObjectName>. We
                            emailed to let them know.
                        </>,
                    );
                } else {
                    toast.warning(
                        <>
                            {vars.email} now has access to <ObjectName>{team.name}</ObjectName>, but
                            the email to tell them didn&apos;t send.
                        </>,
                    );
                }
                props.onOpenChange?.(false);
            },
        }),
    );

    useEffect(() => {
        if (props.open) {
            form.reset();
            mutation.reset();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition only
    }, [props.open]);

    const handleSubmit = form.handleSubmit(
        (data) =>
            mutation.mutate({
                organizationId: organization.id,
                teamId: team.id,
                email: data.email,
            }),
        (errors) => {
            console.warn("Form validation errors:", errors);
        },
    );

    return (
        <Dialog {...props}>
            <DialogContent {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>Invite</DialogTitle>
                    <DialogDescription>
                        Invite someone to <ObjectName>{team.name}</ObjectName>.
                    </DialogDescription>
                </DialogHeader>
                <DialogBody>
                    <form id={formId} onSubmit={handleSubmit}>
                        <FieldGroup>
                            <Controller
                                name="email"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor={`${formId}-email`}>Email</FieldLabel>
                                        <Input
                                            id={`${formId}-email`}
                                            type="email"
                                            autoFocus
                                            ignorePasswordManagers
                                            aria-invalid={fieldState.invalid}
                                            {...field}
                                        />
                                        <FieldDescription>
                                            They join <ObjectName>{organization.name}</ObjectName>{" "}
                                            as a member, with access to this team. If they&apos;re
                                            already in the organisation, they get access straight
                                            away.
                                        </FieldDescription>
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                        </FieldGroup>
                    </form>
                </DialogBody>
                <DialogFooter>
                    <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                    <MutationButton
                        type="submit"
                        form={formId}
                        status={mutation.status}
                        text={{ idle: "Send", pending: "Sending", success: "Sent" }}
                    />
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
