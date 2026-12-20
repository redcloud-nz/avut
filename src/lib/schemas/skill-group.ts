/*
 *  Copyright (c) 2025 Redcloud Development, Ltd.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type { SkillGroup as SkillGroupRecord } from "@/generated/prisma/client";

import { nanoId16 } from "../id";
import { propertiesSchema, recordStatusSchema, tagsSchema, zodNanoId16 } from "../validation";

import { SkillPackageId } from "./skill-package";

export type { SkillGroupRecord };

export const SkillGroupId = {
    schema: zodNanoId16("SkillGroupId expected").brand<"SkillGroupId">(),

    create: () => SkillGroupId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => SkillGroupId.schema.safeParse(value).data ?? null,
} as const;

export type SkillGroupId = string & z.BRAND<"SkillGroupId">;

const skillGroupSchema = z.object({
    id: SkillGroupId.schema,
    skillPackageId: SkillPackageId.schema,
    name: z.string().min(1).max(100),
    description: z.string().max(500),
    tags: tagsSchema,
    properties: propertiesSchema,
    sequence: z.number().int().nonnegative(),
    defaultInclude: z.boolean().default(true),
    status: recordStatusSchema.default("Active"),
    createdAt: z.iso.datetime().default(() => new Date().toISOString()),
    updatedAt: z.iso.datetime().default(() => new Date().toISOString()),
});

export const SkillGroup = {
    schema: skillGroupSchema,

    modifiableSchema: skillGroupSchema.pick({
        name: true,
        description: true,
        tags: true,
        properties: true,
        defaultInclude: true,
    }),

    fromRecord: (record: SkillGroupRecord) =>
        skillGroupSchema.parse({
            ...record,
            createdAt: record?.createdAt?.toISOString(),
            updatedAt: record?.updatedAt?.toISOString(),
        }),
};

export type SkillGroup = z.infer<typeof skillGroupSchema>;

export type ModifiableSkillGroup = z.infer<typeof SkillGroup.modifiableSchema>;

export const SkillGroupRef = {
    schema: z.object({
        id: SkillGroupId.schema,
        skillPackageId: SkillPackageId.schema,
        name: z.string().min(1).max(100),
    }),
} as const;

export type SkillGroupRef = z.infer<typeof SkillGroupRef.schema>;
