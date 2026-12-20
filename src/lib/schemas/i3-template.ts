/*
 *  Copyright (c) 2026 Redcloud Development, Ltd.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type {
    I3Template_D4H as I3Template_D4HRecord,
    I3Template as I3TemplateRecord,
} from "@/generated/prisma/client";

import { nanoId16 } from "../id";
import { recordStatusSchema, zodNanoId16, zodTmplString } from "../validation";

export const I3TemplateId = {
    schema: zodNanoId16("I3TemplateId expected").brand<"I3TemplateId">(),

    create: () => I3TemplateId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => I3TemplateId.schema.safeParse(value).data ?? null,
} as const;

export type I3TemplateId = string & z.BRAND<"I3TemplateId">;

const i3BrandModelRuleValues = ["Required", "Optional", "None"] as const;

/**
 * Whether a template's items carry a brand and model in D4H (the
 * `I3BrandModelRule` Prisma enum). `Optional` is the default.
 */
export const I3BrandModelRule = {
    values: i3BrandModelRuleValues,
    schema: z.enum(i3BrandModelRuleValues),
    label: {
        Required: "Required",
        Optional: "Optional",
        None: "None",
    },
    description: {
        Required: "Items need a model, and so a brand.",
        Optional: "Brand and model may be blank. If set, they must be one of the variants.",
        None: "This type has no meaningful brand or model. Leave them blank.",
    },
} as const;

export type I3BrandModelRule = (typeof i3BrandModelRuleValues)[number];

const i3TemplateSchema = z.object({
    id: I3TemplateId.schema,
    organizationId: z.string(),
    name: z.string().min(1).max(100),
    description: z.string().max(500),
    d4h: z
        .object({
            categoryId: z.number(),
            categoryTitle: z.string(),
            kindId: z.number(),
            kindTitle: z.string(),
            outputRefFormat: zodTmplString([
                "category.id",
                "category.name",
                "kind.id",
                "kind.title",
                "brand.id",
                "brand.title",
                "model.id",
                "model.title",
                "team.id",
                "team.prefix",
                "member.id",
                "member.ref",
            ]),
            requireSN: z.boolean(),
            brandModelRule: I3BrandModelRule.schema,
        })
        .nullable(),
    status: recordStatusSchema,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
});

export const I3Template = {
    schema: i3TemplateSchema,

    modifiableSchema: i3TemplateSchema.pick({
        name: true,
        description: true,
        d4h: true,
    }),

    fromRecord: (record: I3TemplateRecord & { d4h: I3Template_D4HRecord | null }): I3Template => {
        return i3TemplateSchema.parse({
            ...record,
            createdAt: record?.createdAt?.toISOString(),
            updatedAt: record?.updatedAt?.toISOString(),
        });
    },
};

export type I3Template = z.infer<typeof i3TemplateSchema>;

export type ModifiableI3Template = z.infer<typeof I3Template.modifiableSchema>;

export const I3TemplateRef = {
    schema: i3TemplateSchema.pick({
        id: true,
        name: true,
    }),
} as const;

export type I3TemplateRef = z.infer<typeof I3TemplateRef.schema>;
