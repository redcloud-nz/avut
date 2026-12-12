/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { RefObject, useEffect, useId } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";

import { organizationsEffects } from "@/client/organizations-effects";
import {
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
    DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { ObjectName } from "@/components/ui/typography";
import { useOrganization } from "@/hooks/use-organization";
import { useReturnFocus } from "@/hooks/use-return-focus";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { trpc } from "@/trpc/client";

export type UpdateMemberRolesMember = {
    userId: string;
    name: string;
    /** The member's non-owner roles in form shape (`OrganizationRole.formDefaults`). */
    roles: OrganizationRole[];
    isOwner: boolean;
};

/**
 * Edits an organisation member's roles. Controlled by its host, which owns the `?action=` param
 * and the trigger. `owner` isn't offered: it's granted and revoked separately.
 */
export function OrganizationRoles_UpdateMemberRoles_Dialog({
    open,
    onOpenChange,
    member,
    returnFocusRef,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    member: UpdateMemberRolesMember;
    /** Where focus goes on close when the opener is gone. */
    returnFocusRef?: RefObject<HTMLElement | null>;
}) {
    const organization = useOrganization();
    const returnFocus = useReturnFocus(returnFocusRef);

    const roleDefaults = { roles: member.roles };

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(memberRolesSchema(member.isOwner)),
        defaultValues: roleDefaults,
    });

    const mutation = useMutation(
        trpc.organizations.setOrganizationMemberRole.mutationOptions({
            meta: { effects: organizationsEffects.setOrganizationMemberRole },
            onError(error) {
                console.error("Failed to update user roles:", error);
                toast.error(`Failed to update user roles: ${error.message}`);
            },
            onSuccess() {
                toast.success(
                    <>
                        User <ObjectName>{member.name}</ObjectName> roles updated.
                    </>,
                );

                onOpenChange(false);
            },
        }),
    );

    useEffect(() => {
        if (open) {
            form.reset(roleDefaults);
            mutation.reset();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state on the open transition (or a member change) only
    }, [open, member.userId]);

    // `isModuleEnabled` accounts for the module's Vercel flag as well as the org's own setting.
    const moduleGatedRoles = OrganizationRole.moduleGatedOptions((id) =>
        organization.isModuleEnabled(id),
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent size="lg" {...returnFocus}>
                <DialogHeader>
                    <DialogTitle>Update User Roles</DialogTitle>
                    <DialogDescription>
                        Update the roles for user <ObjectName>{member.name}</ObjectName>.
                    </DialogDescription>
                </DialogHeader>
                <DialogBody>
                    <FormProvider {...form}>
                        <form
                            id={formId}
                            onSubmit={form.handleSubmit(
                                (data) => {
                                    mutation.mutate({
                                        organizationId: organization.id,
                                        userId: member.userId,
                                        roles: data.roles,
                                    });
                                },
                                (errors) => {
                                    console.warn("Form validation errors:", errors);
                                },
                            )}
                        >
                            <FieldGroup>
                                <RoleFields
                                    moduleGatedRoles={moduleGatedRoles}
                                    isOwner={member.isOwner}
                                />
                            </FieldGroup>
                        </form>
                    </FormProvider>
                </DialogBody>
                <DialogFooter>
                    <DialogCloseButton variant="outline">Cancel</DialogCloseButton>
                    <MutationButton
                        type="submit"
                        form={formId}
                        status={mutation.status}
                        text={{
                            idle: "Update User",
                            pending: "Updating User",
                            success: "User Updated",
                        }}
                    />
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
