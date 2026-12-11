/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { FormEvent, RefObject, useId, useState } from "react";
import { toast } from "sonner";
import * as z from "zod";

import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { invitationsEffects } from "@/client/invitations-effects";
import { teamUsersEffects } from "@/client/team-users-effects";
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
import { DialogBoundary } from "@/components/ui/dialog-boundary";
import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ObjectName } from "@/components/ui/typography";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { TeamData } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { trpc } from "@/trpc/client";

type AddToTeamProps = DialogProps & {
    team: TeamData;
    /** Where focus goes on close when the control that opened the dialog is gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Adds someone to the team (`?action=add`), in two sections: grant access to a user of the
 * organization who has none yet, or invite someone new by email. An invitation to someone who
 * turns out to be in the organization already grants access straight away. Host-driven: team
 * admin's Users list owns the param.
 */
export function TeamAdmin_AddToTeam_Dialog({ team, returnFocusRef, ...props }: AddToTeamProps) {
    const returnFocus = useReturnFocus(returnFocusRef);

    return (
        <Dialog {...props}>
            <DialogContent {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>Add to Team</DialogTitle>
                    <DialogDescription>
                        Give someone access to <ObjectName>{team.name}</ObjectName>.
                    </DialogDescription>
                </DialogHeader>
                <DialogBoundary>
                    {/* Remounted each time it opens, so it starts empty. */}
                    {props.open && (
                        <AddToTeam_Body team={team} onDone={() => props.onOpenChange?.(false)} />
                    )}
                </DialogBoundary>
            </DialogContent>
        </Dialog>
    );
}

function AddToTeam_Body({ team, onDone }: { team: TeamData; onDone: () => void }) {
    return (
        <>
            <DialogBody>
                <FieldGroup>
                    <GrantAccess_Section team={team} onDone={onDone} />
                    <FieldSeparator>or</FieldSeparator>
                    <Invite_Section team={team} onDone={onDone} />
                </FieldGroup>
            </DialogBody>
            <DialogFooter>
                <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
            </DialogFooter>
        </>
    );
}

/** Someone already in the organization. */
function GrantAccess_Section({ team, onDone }: { team: TeamData; onDone: () => void }) {
    const organization = useOrganization();
    const ids = { organizationId: organization.id, teamId: team.id };
    const id = useId();

    const { data: grantableUsers } = useSuspenseQuery(
        trpc.teamUsers.listGrantableUsers.queryOptions(ids),
    );
    const [userId, setUserId] = useState<UserId | null>(null);
    const queryClient = useQueryClient();

    const mutation = useMutation(
        trpc.teamUsers.grantTeamAccess.mutationOptions({
            meta: { effects: teamUsersEffects.grantTeamAccess },
            onError(error) {
                // A role change that fails after the grant leaves the grant made, so the user
                // may no longer be grantable.
                void queryClient.invalidateQueries(
                    trpc.teamUsers.listGrantableUsers.queryFilter(ids),
                );
                console.error("Failed to grant team access:", error);
                toast.error(`Failed to grant team access: ${error.message}`);
            },
            onSuccess(_data, vars) {
                const user = grantableUsers.find((u) => u.id === vars.userId);
                toast.success(
                    <>
                        <ObjectName>{user?.name}</ObjectName> now has access to{" "}
                        <ObjectName>{team.name}</ObjectName>.
                    </>,
                );
                onDone();
            },
        }),
    );

    function handleSubmit(ev: FormEvent) {
        ev.preventDefault();
        if (userId) mutation.mutate({ ...ids, userId });
    }

    return (
        <form onSubmit={handleSubmit}>
            <Field>
                <FieldLabel htmlFor={`${id}-user`}>Someone in the organisation</FieldLabel>
                <div className="flex gap-2">
                    <SearchableSelect
                        id={`${id}-user`}
                        className="min-w-0 flex-1"
                        value={userId}
                        onValueChange={(value) => setUserId((value as UserId) || null)}
                        options={grantableUsers.map((user) => ({
                            value: user.id,
                            label: user.name,
                            subtitle: user.email,
                        }))}
                        placeholder="Select a user"
                        searchPlaceholder="Search users..."
                        emptyMessage="Everyone in the organisation has access."
                    />
                    <MutationButton
                        type="submit"
                        disabled={!userId}
                        status={mutation.status}
                        text={{ idle: "Grant Access", pending: "Granting", success: "Granted" }}
                    />
                </div>
            </Field>
        </form>
    );
}

/** Someone new, by email. */
function Invite_Section({ team, onDone }: { team: TeamData; onDone: () => void }) {
    const organization = useOrganization();
    const id = useId();

    const [email, setEmail] = useState("");
    const [error, setError] = useState<string | null>(null);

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
                onDone();
            },
        }),
    );

    function handleSubmit(ev: FormEvent) {
        ev.preventDefault();
        const parsed = z.email().safeParse(email.trim());
        if (!parsed.success) {
            setError("Please enter a valid email address");
            return;
        }
        setError(null);
        mutation.mutate({
            organizationId: organization.id,
            teamId: team.id,
            email: parsed.data,
            roles: ["member"],
        });
    }

    return (
        <form onSubmit={handleSubmit} noValidate>
            <Field data-invalid={!!error}>
                <FieldLabel htmlFor={`${id}-email`}>Someone new</FieldLabel>
                <div className="flex gap-2">
                    <Input
                        id={`${id}-email`}
                        type="email"
                        className="min-w-0 flex-1"
                        placeholder="Email address"
                        ignorePasswordManagers
                        aria-invalid={!!error}
                        value={email}
                        onChange={(ev) => setEmail(ev.target.value)}
                    />
                    <MutationButton
                        type="submit"
                        disabled={!email.trim()}
                        status={mutation.status}
                        text={{ idle: "Send Invitation", pending: "Sending", success: "Sent" }}
                    />
                </div>
                {error && <FieldError errors={[{ message: error }]} />}
                <FieldDescription>
                    They join <ObjectName>{organization.name}</ObjectName> as a member, with access
                    to this team, once they accept. If they&apos;re already in the organisation,
                    they get access straight away.
                </FieldDescription>
            </Field>
        </form>
    );
}
