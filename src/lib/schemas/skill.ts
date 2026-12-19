/*
 *  Copyright (c) 2026 Redcloud Development, Ltd.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type { Skill as SkillRecord } from "@/generated/prisma/client";

import { nanoId16 } from "../id";
import { propertiesSchema, recordStatusSchema, tagsSchema, zodNanoId16 } from "../validation";

import { SkillGroupId } from "./skill-group";
import { SkillPackageId } from "./skill-package";

export type { SkillRecord };

export const SkillId = {
    schema: zodNanoId16("SkillId expected").brand<"SkillId">(),

    create: () => SkillId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => SkillId.schema.safeParse(value).data ?? null,
} as const;

export type SkillId = string & z.BRAND<"SkillId">;

const skillSchema = z.object({
    id: SkillId.schema,
    skillPackageId: SkillPackageId.schema,
    skillGroupId: SkillGroupId.schema,
    name: z.string().min(1).max(100),
    description: z.string().max(500),
    tags: tagsSchema,
    properties: propertiesSchema,
    sequence: z.number().int().nonnegative(),
    frequency: z
        .number({ error: "Enter a number of months" })
        .int("Enter a whole number of months")
        .nonnegative()
        .default(12),
    defaultInclude: z.boolean().default(true),
    defaultRequired: z.boolean().default(false),
    status: recordStatusSchema.default("Active"),
    createdAt: z.iso.datetime().default(() => new Date().toISOString()),
    updatedAt: z.iso.datetime().default(() => new Date().toISOString()),
});

export const Skill = {
    schema: skillSchema,

    modifiableSchema: skillSchema.pick({
        name: true,
        description: true,
        tags: true,
        properties: true,
        defaultInclude: true,
        defaultRequired: true,
        frequency: true,
    }),

    fromRecord: (record: SkillRecord) =>
        skillSchema.parse({
            ...record,
            createdAt: record?.createdAt?.toISOString(),
            updatedAt: record?.updatedAt?.toISOString(),
        }),
};

export type Skill = z.infer<typeof skillSchema>;

export type ModifiableSkill = z.infer<typeof Skill.modifiableSchema>;

export const SkillRef = {
    schema: z.object({
        id: SkillId.schema,
        name: z.string().min(1).max(100),
    }),
} as const;

export type SkillRef = z.infer<typeof SkillRef.schema>;
