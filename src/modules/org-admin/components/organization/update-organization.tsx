/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { FieldValue } from "@/components/ui/field-value";
import { Input } from "@/components/ui/input";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import {
    ModifiableOrganizationData,
    OrganizationData,
    OrganizationId,
} from "@/lib/schemas/organization";
import { trpc } from "@/trpc/client";

/** The Update Organisation page's content: its trail and the form in a card. */
export function AdminModule_UpdateOrganization_Content() {
    const organization = useOrganization();

    return (
        <>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Organisation",
                        href: route("/orgs/[slug]/admin/organization", {
                            slug: organization.slug,
                        }),
                    },
                ]}
                className="mb-2"
            />
            <Card>
                <CardHeader>
                    <CardTitle>Update Organisation</CardTitle>
                </CardHeader>
                <CardContent>
                    <AdminModule_UpdateOrganization_Form organizationId={organization.id} />
                </CardContent>
            </Card>
        </>
    );
}

export function AdminModule_UpdateOrganization_Form({
    organizationId,
}: {
    organizationId: OrganizationId;
}) {
    const queryClient = useQueryClient();
    const router = useRouter();

    const { data: organization } = useSuspenseQuery(
        trpc.organizations.getOrganization.queryOptions({
            organizationId,
        }),
    );

    const formId = useId();
    const form = useForm({
        resolver: zodResolver(OrganizationData.modifiableSchema),
        defaultValues: {
            name: organization.name,
            slug: organization.slug,
        },
    });

    const mutation = useMutation(
        trpc.organizations.updateOrganization.mutationOptions({
            async onError(error) {
                if (error.shape?.cause?.name == "FieldConflictError") {
                    form.setError(error.shape.cause.message as keyof ModifiableOrganizationData, {
                        message: error.message,
                    });
                }
            },
            async onSuccess() {
                router.push(route("/orgs/[slug]/admin/organization", { slug: organization.slug }));
                queryClient.invalidateQueries(
                    trpc.organizations.getOrganization.queryFilter({
                        organizationId: organization.id,
                    }),
                );
            },
        }),
    );

    const handleSubmit = form.handleSubmit(async (formData) => {
        toast.promise(
            async () => {
                await mutation.mutateAsync({
                    organizationId: organization.id,
                    update: formData,
                });
            },
            {
                loading: "Updating organization...",
                success: "Organization updated",
                error: "Failed to update organization",
            },
        );
    });

    return (
        <form id={formId} onSubmit={handleSubmit}>
            <FieldGroup>
                <Field orientation="responsive">
                    <FieldLabel>Organisation ID</FieldLabel>
                    <FieldValue format="id">{organization.id}</FieldValue>
                </Field>
                <Controller
                    name="name"
                    control={form.control}
                    render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid} orientation="responsive">
                            <FieldLabel htmlFor={`${formId}-name`}>Name</FieldLabel>
                            <Input
                                id={`${formId}-name`}
                                aria-invalid={fieldState.invalid}
                                {...field}
                            />
                            {fieldState.error && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )}
                />
                <Controller
                    name="slug"
                    control={form.control}
                    render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid} orientation="responsive">
                            <FieldLabel htmlFor={`${formId}-slug`}>Slug</FieldLabel>
                            <Input
                                id={`${formId}-slug`}
                                aria-invalid={fieldState.invalid}
                                {...field}
                            />
                            {fieldState.error && <FieldError errors={[fieldState.error]} />}
                        </Field>
                    )}
                />
                <Field orientation="horizontal">
                    <Button type="submit" form={formId} disabled={mutation.isPending}>
                        Update
                    </Button>
                    <Button type="button" variant="outline" onClick={() => form.reset()} asChild>
                        <Link
                            href={route("/orgs/[slug]/admin/organization", {
                                slug: organization.slug,
                            })}
                        >
                            Cancel
                        </Link>
                    </Button>
                </Field>
            </FieldGroup>
        </form>
    );
}
