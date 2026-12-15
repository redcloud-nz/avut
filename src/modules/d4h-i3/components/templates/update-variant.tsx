/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useEffect, useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";

import { i3Effects } from "@/client/i3-effects";
import { D4HEquipmentBrandSelect } from "@/components/controls/d4h-equipment-brand-select";
import { D4HEquipmentModelSelect } from "@/components/controls/d4h-equipment-model-select";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ObjectName } from "@/components/ui/typography";
import { useLogger } from "@/hooks/use-logger";
import { useOrganization } from "@/hooks/use-organization";
import { I3Template } from "@/lib/schemas/i3-template";
import { I3TemplateVariant } from "@/lib/schemas/i3-template-variant";
import { useOrganisationOnlyId } from "@/modules/d4h-i3/lib/use-organisation-only-id";
import { trpc } from "@/trpc/client";

interface D4HI3Module_UpdateVariant_DialogProps extends DialogProps {
    template: I3Template;
    variant: I3TemplateVariant;
}

export function D4HI3Module_UpdateVariant_Dialog({
    template,
    variant,
    ...props
}: D4HI3Module_UpdateVariant_DialogProps) {
    const logger = useLogger("I3", "Template_UpdateVariant");
    const organization = useOrganization();
    const organisationOnlyId = useOrganisationOnlyId();

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(I3TemplateVariant.modifiableSchema),
        defaultValues: variant,
    });

    const mutation = useMutation(
        trpc.i3.updateTemplateVariant.mutationOptions({
            meta: { effects: i3Effects.updateTemplateVariant },
            onError(error) {
                logger.error("Failed to update template variant", error);
                toast.error(`Failed to update template variant: ${error.message}`);
            },
            onSuccess({ updated }) {
                logger.info(
                    `Template variant "${updated.name}" updated in template "${template.name}".`,
                );
                toast.success(
                    `Template variant "${updated.name}" updated in template "${template.name}".`,
                );

                handleOpenChange(false);
            },
        }),
    );

    useEffect(() => {
        if (props.open) {
            form.reset(variant);
            mutation.reset();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh state when opening or when the target row changes under an open dialog
    }, [props.open, variant.id]);

    function handleOpenChange(open: boolean) {
        props.onOpenChange?.(open);
    }

    const handleSubmit = form.handleSubmit(
        (formData) => {
            logger.log(`Updating I3TemplateVariant(${variant.id}) with data:`, formData);
            mutation.mutate({
                organizationId: organization.id,
                templateId: template.id,
                variantId: variant.id,
                update: formData,
            });
        },
        (errors) => {
            logger.warn("Form validation failed:", errors);
        },
    );

    const selectedBrandId = form.watch("d4h.brandId");

    return (
        <Dialog {...props} onOpenChange={handleOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Update Template Variant</DialogTitle>
                    <DialogDescription>
                        Update the details of this variant of template{" "}
                        <ObjectName>{template.name}</ObjectName>.
                    </DialogDescription>
                </DialogHeader>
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
                                            autoFocus
                                            autoComplete="off"
                                            aria-invalid={fieldState.invalid}
                                            {...field}
                                        />
                                    </Field>
                                )}
                            />
                            <Controller
                                name="size"
                                control={form.control}
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor={`${formId}-size`}>
                                            Size (optional)
                                        </FieldLabel>
                                        <Input
                                            id={`${formId}-size`}
                                            autoComplete="off"
                                            aria-invalid={fieldState.invalid}
                                            {...field}
                                            value={field.value ?? ""}
                                        />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                            <Controller
                                control={form.control}
                                name="d4h.brandId"
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor={`${formId}-brand`}>Brand</FieldLabel>

                                        <D4HEquipmentBrandSelect
                                            organisationOnlyId={organisationOnlyId}
                                            value={field.value}
                                            fallbackTitle={variant.d4h?.brandTitle}
                                            onChange={(brand) => {
                                                field.onChange(brand.id);
                                                form.setValue("d4h.brandTitle", brand.title);

                                                // Reset model selection when brand changes
                                                form.setValue("d4h.modelId", 0);
                                                form.setValue("d4h.modelTitle", "");
                                            }}
                                            slotProps={{
                                                trigger: { id: `${formId}-brand` },
                                            }}
                                        />
                                        {fieldState.error && (
                                            <FieldError errors={[fieldState.error]} />
                                        )}
                                    </Field>
                                )}
                            />
                            <Controller
                                control={form.control}
                                name="d4h.modelId"
                                render={({ field, fieldState }) => (
                                    <Field data-invalid={fieldState.invalid}>
                                        <FieldLabel htmlFor={`${formId}-model`}>Model</FieldLabel>
                                        <D4HEquipmentModelSelect
                                            organisationOnlyId={organisationOnlyId}
                                            value={field.value}
                                            fallbackTitle={variant.d4h?.modelTitle}
                                            onChange={(model) => {
                                                field.onChange(model.id);
                                                form.setValue("d4h.modelTitle", model.title);
                                            }}
                                            brandId={selectedBrandId}
                                            slotProps={{
                                                trigger: { id: `${formId}-model` },
                                            }}
                                        />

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
                        text={{
                            idle: "Update",
                            pending: "Updating...",
                            success: "Updated",
                        }}
                    />
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
