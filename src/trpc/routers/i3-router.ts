/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { TRPCError } from "@trpc/server";

import { I3IssueItemsFormProcessor } from "@/forms/i3-issue-items/processor";
import { I3IssueItemsFormData } from "@/forms/i3-issue-items/schema";
import { I3ReturnItemsFormProcessor } from "@/forms/i3-return-items/processor";
import { returnItems } from "@/forms/i3-return-items/return-items";
import { I3ReturnItemsFormData } from "@/forms/i3-return-items/schema";
import { diffObject } from "@/lib/diff";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { I3IssueItemsForm, I3ReturnItemsForm } from "@/lib/forms";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { I3Template, I3TemplateId } from "@/lib/schemas/i3-template";
import { I3TemplateVariant, I3TemplateVariantId } from "@/lib/schemas/i3-template-variant";
import { getConfiguredD4HAccessToken, toD4HCredentialRef } from "@/server/d4h-access-token";
import { getD4HTeamMembers } from "@/server/d4h-api/client";
import { fetchD4HEquipmentItem } from "@/server/d4h-api/equipment";
import { requireD4HTeamPermission } from "@/server/d4h-permissions";
import * as Forms from "@/server/services/forms";
import * as I3Templates from "@/server/services/i3-templates";

import { createTrpcRouter, organizationProcedure } from "../init";
import { Messages } from "../messages";

export const i3Router = createTrpcRouter({
    /**
     * Create a new I3 Template.
     */
    createTemplate: organizationProcedure({ i3Template: ["create"] })
        .input(
            z.object({
                templateId: I3TemplateId.schema,
                create: I3Template.modifiableSchema,
            }),
        )
        .output(z.object({ created: I3Template.schema }))
        .mutation(async ({ ctx, input: { templateId, create } }) => {
            const diff = diffObject({}, create);

            const [created] = await ctx.prisma.$transaction([
                ctx.prisma.i3Template.create({
                    data: {
                        id: templateId,
                        organizationId: ctx.organizationId,
                        name: create.name,
                        description: create.description,
                        d4h: create.d4h
                            ? {
                                  create: {
                                      ...create.d4h,
                                  },
                              }
                            : undefined,
                    },
                    include: {
                        d4h: true,
                    },
                }),
                ctx.logEvent({
                    action: "Create",
                    objectType: "I3Template",
                    objectId: templateId,
                    changes: diff,
                }),
            ]);

            return { created: I3Template.fromRecord(created) };
        }),

    /**
     * Create a new I3 Template Variant for a given template.
     * @param templateId The ID of the template to create the variant for. The template must belong to the organization.
     * @param variantId The ID of the new template variant.
     * @param create The data for the new template variant.
     * @returns The created template variant.
     */
    createTemplateVariant: organizationProcedure({ i3Template: ["update"] })
        .input(
            z.object({
                templateId: I3TemplateId.schema,
                variantId: I3TemplateVariantId.schema,
                create: I3TemplateVariant.modifiableSchema,
            }),
        )
        .output(z.object({ created: I3TemplateVariant.schema }))
        .mutation(async ({ ctx, input: { templateId, variantId, create } }) => {
            // Ensure the template exists and belongs to the organization
            await I3Templates.requireById(ctx, templateId);

            const diff = diffObject({}, create);

            const [created] = await ctx.prisma.$transaction([
                ctx.prisma.i3TemplateVariant.create({
                    data: {
                        id: variantId,
                        templateId: templateId,
                        name: create.name,
                        size: create.size,
                        d4h: create.d4h
                            ? {
                                  create: {
                                      ...create.d4h,
                                  },
                              }
                            : undefined,
                    },
                    include: {
                        d4h: true,
                    },
                }),
                ctx.logEvent({
                    action: "Create",
                    objectType: "I3TemplateVariant",
                    objectId: variantId,
                    changes: diff,
                }),
            ]);

            return { created: I3TemplateVariant.fromRecord(created) };
        }),

    /**
     * Soft-deletes an I3 Template (reversible via `recoverTemplate`). Idempotent —
     * deleting an already-deleted template returns it unchanged. `I3TemplateVariant` rows are
     * left untouched — out of scope for #295.
     */
    deleteTemplate: organizationProcedure({ i3Template: ["delete"] })
        .input(z.object({ templateId: I3TemplateId.schema }))
        .output(z.object({ deleted: I3Template.schema }))
        .mutation(async ({ ctx, input: { templateId } }) => {
            return { deleted: await I3Templates.deleteRecord(ctx, templateId) };
        }),

    /**
     * Delete a D4H PPE Template Variant. This is a hard delete and cannot be undone.
     */
    deleteTemplateVariant: organizationProcedure({ i3Template: ["update"] })
        .input(
            z.object({
                templateId: I3TemplateId.schema,
                variantId: I3TemplateVariantId.schema,
            }),
        )
        .output(z.object({ deleted: I3TemplateVariant.schema }))
        .mutation(async ({ ctx, input: { templateId, variantId } }) => {
            const existing = await ctx.prisma.i3TemplateVariant.findUnique({
                where: {
                    id: variantId,
                    template: {
                        id: templateId,
                        organizationId: ctx.organizationId,
                    },
                },
                include: { d4h: true },
            });

            if (!existing)
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: Messages.i3TemplateVariantNotFound(variantId),
                });

            await ctx.prisma.$transaction([
                ctx.prisma.i3TemplateVariant.delete({
                    where: { id: variantId },
                }),
                ctx.logEvent({
                    action: "Delete",
                    objectType: "I3TemplateVariant",
                    objectId: variantId,
                }),
            ]);

            return { deleted: I3TemplateVariant.fromRecord(existing) };
        }),

    /**
     * Get a single I3 Template. Its variants are listed separately (`listTemplateVariants`).
     *
     * @throws TRPCError(NOT_FOUND) if the template does not exist in the organization.
     */
    getTemplate: organizationProcedure({ i3Template: ["view"] })
        .input(z.object({ templateId: I3TemplateId.schema }))
        .output(I3Template.schema)
        .query(async ({ ctx, input: { templateId } }) => {
            const template = await ctx.prisma.i3Template.findUnique({
                where: { id: templateId, organizationId: ctx.organizationId },
                include: { d4h: true },
            });

            if (!template)
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: Messages.i3TemplateNotFound(templateId),
                });

            return I3Template.fromRecord(template);
        }),

    /**
     * The ids of the organization's templates and variants that can be issued to D4H team
     * `teamId`: those whose D4H records the team lists and that the team or its D4H organisation
     * owns. See `src/lib/i3-template-fit.ts`.
     *
     * @throws TRPCError(NOT_FOUND) if the user's D4H token doesn't reach the team.
     */
    listTemplateFits: organizationProcedure({ i3Item: ["issue"] })
        .input(z.object({ teamId: z.number() }))
        .output(
            z.object({
                templateIds: z.array(I3TemplateId.schema),
                variantIds: z.array(I3TemplateVariantId.schema),
            }),
        )
        .query(async ({ ctx, input: { teamId } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);

            return I3Templates.listFitsForD4HTeam(ctx, { accessToken, teamId });
        }),

    /**
     * List all D4H PPE Templates for the organization.
     */
    listTemplates: organizationProcedure({ i3Template: ["view"] })
        .output(
            z.array(
                I3Template.schema.extend({
                    variants: z.array(I3TemplateVariant.schema),
                }),
            ),
        )
        .query(async ({ ctx }) => {
            const templates = await ctx.prisma.i3Template.findMany({
                where: { organizationId: ctx.organizationId, status: { not: "Deleted" } },
                include: {
                    d4h: true,
                    variants: {
                        include: {
                            d4h: true,
                        },
                    },
                },
            });
            return templates.map((template) => ({
                ...I3Template.fromRecord(template),
                variants: template.variants.map(I3TemplateVariant.fromRecord),
            }));
        }),

    /**
     * List configured variants optionally filtered by template.
     *
     * @param templateId Optional template ID to filter variants by. If not provided, all variants for the organization will be returned.
     * @returns List of template variants matching the filter criteria.
     */
    listTemplateVariants: organizationProcedure({ i3Template: ["view"] })
        .input(
            z.object({
                templateId: I3TemplateId.schema.optional(),
            }),
        )
        .output(z.array(I3TemplateVariant.schema))
        .query(async ({ ctx, input: { templateId: i3TemplateId } }) => {
            const variants = await ctx.prisma.i3TemplateVariant.findMany({
                where: {
                    template: {
                        organizationId: ctx.organizationId,
                        id: i3TemplateId,
                    },
                },
                include: { d4h: true },
                // The order they were added, which the audit form's sizes follow.
                orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            });

            return variants.map(I3TemplateVariant.fromRecord);
        }),

    /**
     * Recovers a deleted I3 Template in the organization back to Active. Idempotent — recovering
     * an already-active template returns it unchanged.
     * @throws TRPCError(NOT_FOUND) if the template does not exist within the organization.
     * @throws TRPCError(BAD_REQUEST) if the template is not Deleted.
     */
    recoverTemplate: organizationProcedure({ i3Template: ["delete"] })
        .input(z.object({ templateId: I3TemplateId.schema }))
        .output(z.object({ updated: I3Template.schema }))
        .mutation(async ({ ctx, input: { templateId } }) => {
            return { updated: await I3Templates.recover(ctx, templateId) };
        }),

    /**
     * Return one equipment item from the person it's issued to (the item page's quick Return).
     * Does what the Return form does for one item (the checks, a retire task noting who recorded
     * it, the audit log) but sends no email and keeps no form instance.
     *
     * Needs D4H's own Equipment UPDATE permission on the team as well as `i3Item: ["return"]`.
     *
     * @returns How many items were returned (0 or 1), and a message when the item wasn't.
     */
    returnItem: organizationProcedure({ i3Item: ["return"] })
        .input(
            z.object({ teamId: z.number().int(), itemId: z.number().int(), comments: z.string() }),
        )
        .output(z.object({ returned: z.number(), failures: z.array(z.string()) }))
        .mutation(async ({ ctx, input: { teamId, itemId, comments } }) => {
            const accessToken = await getConfiguredD4HAccessToken(ctx.organizationId, ctx.userId);

            await requireD4HTeamPermission(accessToken, teamId, "Equipment", "UPDATE");

            const item = await fetchD4HEquipmentItem(accessToken, teamId, itemId);
            if (!item || item.owner.id !== teamId) {
                throw new NotFoundError(`Equipment item ${itemId} not found in team ${teamId}.`);
            }
            if (item.location?.resourceType !== "Member" || item.location.id == null) {
                throw new ValidationError("This item isn't issued to a person.");
            }

            const memberId = item.location.id;
            // The name is only for the batch description and failure lines: don't fail the
            // return when the member list can't be fetched.
            const members = await getD4HTeamMembers(toD4HCredentialRef(accessToken), teamId).catch(
                () => [],
            );
            const memberName =
                members.find((member) => member.id === memberId)?.name ?? `Member #${memberId}`;

            const { returned, failures } = await returnItems(ctx, {
                accessToken,
                recipient: { id: memberId, teamId, name: memberName },
                items: [{ itemId, ref: item.ref, kindTitle: item.kind.title }],
                comments,
            });

            return { returned, failures };
        }),

    /**
     * Submit an I3 Issue Items form.
     */
    submitIssueItemsForm: organizationProcedure({ i3Item: ["issue"] })
        .input(
            z.object({
                formInstanceId: FormInstanceId.schema,
                formData: I3IssueItemsFormData.schema,
            }),
        )
        .mutation(async ({ ctx, input: { formInstanceId, formData } }) => {
            await Forms.saveInstance(ctx, {
                formInstanceId,
                formKey: I3IssueItemsForm.formKey,
                formData,
            });

            const stageResults = await I3IssueItemsFormProcessor.execute(
                formInstanceId,
                formData,
                ctx,
            );
            const errors = stageResults.flatMap((r) => (r.status === "error" ? [r.error] : []));

            if (errors.length > 0) {
                throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message: errors[0].message,
                    cause: errors[0],
                });
            }
        }),

    /**
     * Submit a Return Items form: save the instance, then run the Return pipeline.
     *
     * @returns How many items were returned, and a message for each item that wasn't.
     */
    submitReturnItemsForm: organizationProcedure({ i3Item: ["return"] })
        .input(
            z.object({
                formInstanceId: FormInstanceId.schema,
                formData: I3ReturnItemsFormData.schema,
            }),
        )
        .output(z.object({ returned: z.number(), failures: z.array(z.string()) }))
        .mutation(async ({ ctx, input: { formInstanceId, formData } }) => {
            await Forms.saveInstance(ctx, {
                formInstanceId,
                formKey: I3ReturnItemsForm.formKey,
                formData,
            });

            const { results, output } = await I3ReturnItemsFormProcessor.executeWithOutput(
                formInstanceId,
                formData,
                ctx,
            );
            const errors = results.flatMap((r) => (r.status === "error" ? [r.error] : []));

            if (errors.length > 0) {
                throw new TRPCError({
                    code: "INTERNAL_SERVER_ERROR",
                    message: errors[0].message,
                    cause: errors[0],
                });
            }

            // Pick the fields: `output` also holds the D4H access token.
            return { returned: output.returned ?? 0, failures: output.failures ?? [] };
        }),

    /**
     * Update a D4H PPE Template. Only the fields included in the input will be updated.
     */
    updateTemplate: organizationProcedure({ i3Template: ["update"] })
        .input(
            z.object({
                templateId: I3TemplateId.schema,
                update: I3Template.modifiableSchema,
            }),
        )
        .output(z.object({ updated: I3Template.schema }))
        .mutation(async ({ ctx, input: { templateId, update } }) => {
            const existing = await I3Templates.requireById(ctx, templateId);

            const [updated] = await ctx.prisma.$transaction([
                ctx.prisma.i3Template.update({
                    where: { id: templateId },
                    data: {
                        name: update.name,
                        description: update.description,
                        d4h: update.d4h
                            ? {
                                  upsert: {
                                      create: {
                                          ...update.d4h,
                                      },
                                      update: {
                                          ...update.d4h,
                                      },
                                  },
                              }
                            : // Deleting a link that doesn't exist throws.
                              existing.d4h
                              ? { delete: true }
                              : undefined,
                    },
                    include: { d4h: true },
                }),
                ctx.logEvent({
                    action: "Update",
                    objectType: "I3Template",
                    objectId: templateId,
                    changes: diffObject(I3Template.modifiableSchema.parse(existing), update),
                }),
            ]);

            return { updated: I3Template.fromRecord(updated) };
        }),

    updateTemplateVariant: organizationProcedure({ i3Template: ["update"] })
        .input(
            z.object({
                templateId: I3TemplateId.schema,
                variantId: I3TemplateVariantId.schema,
                update: I3TemplateVariant.modifiableSchema,
            }),
        )
        .output(z.object({ updated: I3TemplateVariant.schema }))
        .mutation(async ({ ctx, input: { templateId, variantId, update } }) => {
            const existing = await ctx.prisma.i3TemplateVariant.findUnique({
                where: {
                    id: variantId,
                    template: {
                        id: templateId,
                        organizationId: ctx.organizationId,
                    },
                },
                include: { d4h: true },
            });

            if (!existing)
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: Messages.i3TemplateVariantNotFound(variantId),
                });

            const [updated] = await ctx.prisma.$transaction([
                ctx.prisma.i3TemplateVariant.update({
                    where: { id: variantId },
                    data: {
                        name: update.name,
                        size: update.size,
                        d4h: update.d4h
                            ? {
                                  upsert: {
                                      create: {
                                          ...update.d4h,
                                      },
                                      update: {
                                          ...update.d4h,
                                      },
                                  },
                              }
                            : // Deleting a link that doesn't exist throws.
                              existing.d4h
                              ? { delete: true }
                              : undefined,
                    },
                    include: { d4h: true },
                }),
                ctx.logEvent({
                    action: "Update",
                    objectType: "I3TemplateVariant",
                    objectId: variantId,
                    changes: diffObject(I3TemplateVariant.modifiableSchema.parse(existing), update),
                }),
            ]);

            return { updated: I3TemplateVariant.fromRecord(updated) };
        }),
});
