/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useId, type ComponentProps } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";

import { i3AuditCampaignsEffects } from "@/client/i3-audit-campaigns-effects";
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
    DialogTrigger,
} from "@/components/ui/dialog";
import { DialogBoundary } from "@/components/ui/dialog-boundary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RecordCardEditButton } from "@/components/ui/record-card-actions";
import { ObjectName } from "@/components/ui/typography";
import { useOrganization } from "@/hooks/use-organization";
import { I3_AUDIT_CAMPAIGN_NAME_MAX, type I3AuditCampaignRef } from "@/lib/schemas/i3-audit";
import { trpc } from "@/trpc/client";

const formSchema = z.object({
    name: z.string().trim().min(1, "Enter a name.").max(I3_AUDIT_CAMPAIGN_NAME_MAX),
});

/**
 * The Audit Campaign card's pencil and the dialog it opens, to rename the campaign. The page leaves
 * it out when the campaign isn't Active or the viewer lacks `i3Audit: ["update"]`.
 */
export function D4HI3Module_UpdateAuditCampaign_Dialog({
    campaign,
    onOpenChange,
    ...props
}: Omit<ComponentProps<typeof Dialog>, "children" | "onOpenChange"> & {
    campaign: I3AuditCampaignRef;
    onOpenChange: (open: boolean) => void;
}) {
    return (
        <Dialog onOpenChange={onOpenChange} {...props}>
            <DialogTrigger asChild>
                <RecordCardEditButton label="Edit campaign" category="Audit Campaigns" primary />
            </DialogTrigger>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Update Campaign</DialogTitle>
                    <DialogDescription>Change the name of this campaign.</DialogDescription>
                </DialogHeader>
                <DialogBoundary>
                    <UpdateAuditCampaign_Body
                        campaign={campaign}
                        onDone={() => onOpenChange(false)}
                    />
                </DialogBoundary>
            </DialogContent>
        </Dialog>
    );
}

function UpdateAuditCampaign_Body({
    campaign,
    onDone,
}: {
    campaign: I3AuditCampaignRef;
    onDone: () => void;
}) {
    const organization = useOrganization();

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(formSchema),
        defaultValues: { name: campaign.name },
    });

    const mutation = useMutation(
        trpc.i3AuditCampaigns.updateCampaign.mutationOptions({
            meta: { effects: i3AuditCampaignsEffects.updateCampaign },
            onError(error) {
                toast.error(`Failed to update campaign: ${error.message}`);
            },
            onSuccess(_, { update }) {
                toast.success(
                    <>
                        Campaign <ObjectName>{update.name}</ObjectName> updated.
                    </>,
                );
                onDone();
            },
        }),
    );

    const handleSubmit = form.handleSubmit(
        (update) =>
            mutation.mutate({ organizationId: organization.id, campaignId: campaign.id, update }),
        (errors) => {
            console.warn("Form validation errors:", errors);
        },
    );

    return (
        <>
            <DialogBody>
                <form id={formId} onSubmit={handleSubmit}>
                    <FieldGroup>
                        <Controller
                            name="name"
                            control={form.control}
                            render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
                                    <Input
                                        id={`${formId}-name`}
                                        autoComplete="off"
                                        aria-invalid={fieldState.invalid}
                                        {...field}
                                    />
                                    {fieldState.error && <FieldError errors={[fieldState.error]} />}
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
                    text={{ idle: "Update", pending: "Updating", success: "Updated" }}
                />
            </DialogFooter>
        </>
    );
}
