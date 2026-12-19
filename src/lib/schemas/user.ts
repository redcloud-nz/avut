/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type { User as UserRecord } from "@/generated/prisma/client";

import { nanoId16 } from "../id";
import { zodNanoId16 } from "../validation";

export type { UserRecord };

/**
 * A deleted account sits in the system Rubbish bin this long, then is purged (#296). Fixed —
 * the privacy policy's account-closure promise depends on it, so it isn't a setting.
 */
export const USER_RETENTION_DAYS = 14;

export const UserId = {
    schema: zodNanoId16("UserId expected").brand<"UserId">(),

    create: (): UserId => UserId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => UserId.schema.safeParse(value).data ?? null,
} as const;

export type UserId = string & z.BRAND<"UserId">;

const userSchema = z.object({
    id: UserId.schema,
    email: z.email(),
    emailVerified: z.boolean().default(false),
    name: z.string().max(100),
    image: z.url().nullable(),
});

export const UserData = {
    schema: userSchema,

    fromRecord: (record: Pick<UserRecord, "id" | "name" | "email" | "image">): UserData =>
        userSchema.parse({
            ...record,
            image: record.image || null,
        }),
} as const;

export type UserData = z.infer<typeof userSchema>;

export const UserRef = {
    schema: z.object({
        id: UserId.schema,
        name: z.string(),
    }),
} as const;

export type UserRef = z.infer<typeof UserRef.schema>;
