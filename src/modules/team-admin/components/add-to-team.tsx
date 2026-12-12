/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { RefObject, useId, useState } from "react";
import { Controller, FormProvider, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { invitationsEffects } from "@/client/invitations-effects";
import { teamUsersEffects } from "@/client/team-users-effects";
import {
    InvitationRoleFields,
    invitationRoles,
    invitationRolesSchema,
    memberRolesSchema,
    RoleFields,
} from "@/components/organization-roles/invitation-role-fields";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ObjectName } from "@/components/ui/typography";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { OrganizationRole } from "@/lib/schemas/organization-role";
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
 * organization who has none yet (optionally changing their organization roles), or invite someone
 * new by email with chosen roles. An invitation to someone who turns out to be in the
 * organization already grants access straight away and leaves their roles as they are.
 * Host-driven: team admin's Users list owns the param.
 */
export function TeamAdmin_AddToTeam_Dialog({ team, returnFocusRef, ...props }: AddToTeamProps) {
    const returnFocus = useReturnFocus(returnFocusRef);

    return (
        <Dialog {...props}>
            <DialogContent size="lg" {...returnFocus}>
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
                {/* One section at a time, since each has its own set of role checkboxes. */}
                <Tabs defaultValue="grant">
                    <TabsList variant="line" className="mb-4">
                        <TabsTrigger value="grant">In the organisation</TabsTrigger>
                        <TabsTrigger value="invite">Someone new</TabsTrigger>
                    </TabsList>
                    <TabsContent value="grant">
                        <GrantAccess_Section team={team} onDone={onDone} />
                    </TabsContent>
                    <TabsContent value="invite">
                        <Invite_Section team={team} onDone={onDone} />
                    </TabsContent>
                </Tabs>
            </DialogBody>
            <DialogFooter>
                <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
            </DialogFooter>
        </>
    );
}

/** Two role sets are the same set of roles. */
function sameRoles(a: readonly OrganizationRole[], b: readonly OrganizationRole[]) {
    return a.length === b.length && a.every((role) => b.includes(role));
}

/**
 * Someone already in the organization. Once a user is picked, their organization roles show
 * below, and the grant changes them too if they were edited.
 */
function GrantAccess_Section({ team, onDone }: { team: TeamData; onDone: () => void }) {
    const organization = useOrganization();
    const ids = { organizationId: organization.id, teamId: team.id };
    const formId = useId();

    const { data: grantableUsers } = useSuspenseQuery(
        trpc.teamUsers.listGrantableUsers.queryOptions(ids),
    );
    const [userId, setUserId] = useState<UserId | null>(null);
    const picked = grantableUsers.find((user) => user.id === userId) ?? null;
    const queryClient = useQueryClient();

    // The resolver follows the picked user: an owner may hold no other role.
    const form = useForm({
        resolver: zodResolver(memberRolesSchema(picked?.isOwner ?? false)),
        defaultValues: { roles: [] as OrganizationRole[] },
    });

    const mutation = useMutation(
        trpc.teamUsers.grantTeamAccess.mutationOptions({
            meta: { effects: teamUsersEffects.grantTeamAccess },
            onError(error, vars) {
                // A role change that fails after the grant leaves the grant made, so refresh
                // what a successful grant would have.
                for (const effect of teamUsersEffects.grantTeamAccess(vars)) {
                    if (effect.type === "invalidate") {
                        void queryClient.invalidateQueries(effect.filter);
                    }
                }
                console.error("Failed to grant team access:", error);
                toast.error(`Failed to grant team access: ${error.message}`);
            },
            onSuccess(_data, vars) {
                const user = grantableUsers.find((u) => u.id === vars.userId);
                toast.success(
                    <>
                        <ObjectName>{user?.name}</ObjectName> now has access to{" "}
                        <ObjectName>{team.name}</ObjectName>
                        {vars.roles ? ", and their roles are updated." : "."}
                    </>,
                );
                onDone();
            },
        }),
    );

    function handleUserChange(value: string) {
        const user = grantableUsers.find((u) => u.id === value) ?? null;
        setUserId(user?.id ?? null);
        form.reset({ roles: user?.roles ?? [] });
    }

    const handleSubmit = form.handleSubmit(
        (data) => {
            if (!picked) return;
            // Send roles only when they were changed, so an untouched form writes no roles.
            const changed = !sameRoles(data.roles, picked.roles);
            mutation.mutate({ ...ids, userId: picked.id, ...(changed && { roles: data.roles }) });
        },
        (errors) => console.warn("Form validation errors:", errors),
    );

    // `isModuleEnabled` accounts for the module's Vercel flag as well as the org's own setting.
    const moduleGatedRoles = OrganizationRole.moduleGatedOptions((id) =>
        organization.isModuleEnabled(id),
    );

    return (
        <FormProvider {...form}>
            <form id={formId} onSubmit={handleSubmit}>
                <FieldGroup>
                    <Field>
                        <FieldLabel htmlFor={`${formId}-user`}>User</FieldLabel>
                        <div className="flex gap-2">
                            <SearchableSelect
                                id={`${formId}-user`}
                                className="min-w-0 flex-1"
                                value={userId}
                                onValueChange={handleUserChange}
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
                                disabled={!picked}
                                status={mutation.status}
                                text={{
                                    idle: "Grant Access",
                                    pending: "Granting",
                                    success: "Granted",
                                }}
                            />
                        </div>
                        {picked && (
                            <FieldDescription>
                                Their roles in <ObjectName>{organization.name}</ObjectName>. Change
                                them here to update them as you grant access.
                            </FieldDescription>
                        )}
                    </Field>
                    {picked && (
                        <RoleFields moduleGatedRoles={moduleGatedRoles} isOwner={picked.isOwner} />
                    )}
                </FieldGroup>
            </form>
        </FormProvider>
    );
}

const inviteSchema = invitationRolesSchema.extend({
    email: z.string().trim().pipe(z.email("Please enter a valid email address")),
});

/** Someone new, by email, with the roles they join the organization with. */
function Invite_Section({ team, onDone }: { team: TeamData; onDone: () => void }) {
    const organization = useOrganization();
    const formId = useId();

    const form = useForm({
        resolver: zodResolver(inviteSchema),
        defaultValues: { email: "", roles: ["member"] as OrganizationRole[] },
    });
    const email = useWatch({ control: form.control, name: "email" });

    const mutation = useMutation(
        trpc.invitations.createTeamInvitation.mutationOptions({
            meta: { effects: invitationsEffects.createTeamInvitation },
            onError(error) {
                console.error("Failed to invite to team:", error);
                toast.error(`Failed to invite: ${error.message}`);
            },
            onSuccess(result, vars) {
                // An existing member keeps their roles; say so when others were chosen.
                const rolesNote = !sameRoles(vars.roles, ["member"]) && (
                    <> Their roles weren&apos;t changed; edit them with the pencil on their row.</>
                );
                if (result.kind === "invited") {
                    toast.success(`Invitation sent to ${result.email}`);
                } else if (result.emailSent) {
                    toast.success(
                        <>
                            {vars.email} is already in <ObjectName>{organization.name}</ObjectName>,
                            so they now have access to <ObjectName>{team.name}</ObjectName>. We
                            emailed to let them know.{rolesNote}
                        </>,
                    );
                } else {
                    toast.warning(
                        <>
                            {vars.email} now has access to <ObjectName>{team.name}</ObjectName>, but
                            the email to tell them didn&apos;t send.{rolesNote}
                        </>,
                    );
                }
                onDone();
            },
        }),
    );

    const handleSubmit = form.handleSubmit(
        (data) =>
            mutation.mutate({
                organizationId: organization.id,
                teamId: team.id,
                email: data.email,
                roles: invitationRoles(data),
            }),
        (errors) => console.warn("Form validation errors:", errors),
    );

    return (
        <FormProvider {...form}>
            <form id={formId} onSubmit={handleSubmit} noValidate>
                <FieldGroup>
                    <Controller
                        name="email"
                        control={form.control}
                        render={({ field, fieldState }) => (
                            <Field data-invalid={fieldState.invalid}>
                                <FieldLabel htmlFor={`${formId}-email`}>Email address</FieldLabel>
                                <div className="flex gap-2">
                                    <Input
                                        id={`${formId}-email`}
                                        type="email"
                                        className="min-w-0 flex-1"
                                        placeholder="Email address"
                                        ignorePasswordManagers
                                        aria-invalid={fieldState.invalid}
                                        {...field}
                                    />
                                    <MutationButton
                                        type="submit"
                                        disabled={!email.trim()}
                                        status={mutation.status}
                                        text={{
                                            idle: "Send Invitation",
                                            pending: "Sending",
                                            success: "Sent",
                                        }}
                                    />
                                </div>
                                {fieldState.error && <FieldError errors={[fieldState.error]} />}
                                <FieldDescription>
                                    They join <ObjectName>{organization.name}</ObjectName> with the
                                    roles chosen below, and with access to this team, once they
                                    accept. If they&apos;re already in the organisation, they get
                                    access straight away and keep the roles they have.
                                </FieldDescription>
                            </Field>
                        )}
                    />
                    <InvitationRoleFields />
                </FieldGroup>
            </form>
        </FormProvider>
    );
}
