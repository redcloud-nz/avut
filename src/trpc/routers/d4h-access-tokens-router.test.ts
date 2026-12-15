/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";

import { D4HServerCode } from "@/lib/d4h-servers";
import { nanoId16 } from "@/lib/id";
import { D4HAccessTokenMetadata } from "@/lib/schemas/d4h-provider-metadata";
import { OrganizationId } from "@/lib/schemas/organization";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import {
    revalidateD4HAccessToken,
    revalidateD4HApiCache,
    revalidatePersonalD4HAccessTokenForUser,
} from "@/server/d4h-access-token";
import { validateD4HCredential } from "@/server/d4h-api/client";
import { decryptDBValue } from "@/server/encrypt";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { d4hAccessTokensRouter } from "./d4h-access-tokens-router";

/** A `ProviderCredential` row for seeding. `expiresAt` is a `Date` because prisma-mock stores
 * DateTime values verbatim. */
function credentialData({
    id,
    organizationId,
    userId,
    groupId = null,
}: {
    id: string;
    organizationId: string;
    userId: string | null;
    groupId?: string | null;
}) {
    return {
        id,
        provider: "D4H" as const,
        organizationId,
        userId,
        groupId,
        label: "Seeded token",
        access: userId === null ? ("ReadOnly" as const) : ("ReadWrite" as const),
        token: "encrypted:seeded-secret",
        status: "OK",
        expiresAt: new Date("2036-01-01T00:00:00Z"),
        metadata: { provider: "D4H", serverCode: "us", d4HTeams: [], d4HOrganisations: [] },
    };
}

/** Stored metadata that isn't empty, so a test can tell "kept" from "overwritten with empty lists". */
const storedMetadata = {
    provider: "D4H",
    serverCode: "us",
    d4HTeams: [
        {
            id: 7,
            title: "Stored Team",
            resourceType: "Team",
            permissions: { Equipment: { CREATE: true } },
        },
    ],
    d4HOrganisations: [],
};

/** What `validateD4HCredential` returns for a token D4H refuses. */
const rejected = { ok: false, status: 401, statusText: "Unauthorized" } as const;

// d4h-access-tokens-router reaches @/server/auth at import time via ../init. It also imports
// @/server/d4h-api/client and @/server/d4h-access-token, both of which pull in next/cache and
// are not exercised by these tests (they cover the audit-log redaction, not live D4H calls or
// encryption) — stub them out so the module loads under jsdom and never makes a network call.
vi.mock("server-only", () => ({}));

vi.mock("@/server/d4h-api/client", () => ({
    validateD4HCredential: vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        metadata: { d4HTeams: [], d4HOrganisations: [] },
    })),
}));

vi.mock("@/server/d4h-access-token", () => ({
    revalidateD4HAccessToken: vi.fn(),
    revalidateD4HApiCache: vi.fn(),
    revalidatePersonalD4HAccessTokenForUser: vi.fn(),
    toServerOnlyD4HAccessToken: vi.fn((record: { id: string }) => ({
        id: record.id,
        serverCode: "us",
        token: "seeded-secret",
    })),
}));

vi.mock("@/server/cache/organization-settings", () => ({
    revalidateOrganizationSettings: vi.fn(),
}));

// A stored value without the `encrypted:` prefix stands for one that no longer decrypts.
vi.mock("@/server/encrypt", () => ({
    encryptDBValue: (value: string) => `encrypted:${value}`,
    decryptDBValue: vi.fn((value: string) => {
        if (!value.startsWith("encrypted:")) throw new Error("Decrypt failed");
        return value.replace(/^encrypted:/, "");
    }),
}));

describe("d4hAccessTokensRouter.createOrganizationAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["update", "view"] },
                prisma: db,
            }),
        );
    }

    it("never records the raw token in the audit log or returns it", async () => {
        const tokenId = ProviderCredentialId.create();

        const result = await makeCaller().createOrganizationAccessToken({
            organizationId: T.org,
            tokenId,
            create: {
                serverCode: "us",
                label: "Test token",
                access: "ReadWrite",
                token: "super-secret-d4h-key",
            },
        });

        expect(result.created).not.toHaveProperty("token");

        const entries = await db.logEntry.findMany({
            where: { organizationId: T.org },
        });

        expect(entries).toHaveLength(1);
        const changes = entries[0].changes as unknown[];

        // The secret value must never appear anywhere in the recorded changes.
        expect(JSON.stringify(changes)).not.toContain("super-secret-d4h-key");

        // ...and the field is explicitly masked, not merely omitted.
        expect(changes).toContainEqual({ type: "obj_mask", path: ["token"] });

        // The rest of the create payload is still recorded normally.
        expect(changes).toContainEqual({
            type: "obj_add",
            path: ["label"],
            curr: "Test token",
        });

        expect(changes).toContainEqual({ type: "obj_add", path: ["access"], curr: "ReadWrite" });

        // The token itself is still persisted (encrypted) on the record, with the chosen access.
        const stored = await db.providerCredential.findUniqueOrThrow({ where: { id: tokenId } });
        expect(stored.token).not.toBe("super-secret-d4h-key");
        expect(stored.access).toBe("ReadWrite");
        expect(result.created.access).toBe("ReadWrite");
    });

    it("rejects a token D4H refuses, saving and logging nothing", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce(rejected);
        const tokenId = ProviderCredentialId.create();
        const logCountBefore = await db.logEntry.count({ where: { organizationId: T.org } });

        await expect(
            makeCaller().createOrganizationAccessToken({
                organizationId: T.org,
                tokenId,
                create: {
                    serverCode: "us",
                    label: "Bad",
                    access: "ReadOnly",
                    token: "bad-key",
                },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("401") });

        expect(await db.providerCredential.findUnique({ where: { id: tokenId } })).toBeNull();
        expect(await db.logEntry.count({ where: { organizationId: T.org } })).toBe(logCountBefore);
    });

    it("refuses the dev-only demo server without asking D4H", async () => {
        const tokenId = ProviderCredentialId.create();
        const validateCallsBefore = vi.mocked(validateD4HCredential).mock.calls.length;

        await expect(
            makeCaller().createOrganizationAccessToken({
                organizationId: T.org,
                tokenId,
                create: {
                    serverCode: "demo" as D4HServerCode as "ap",
                    label: "Demo",
                    access: "ReadWrite",
                    token: "demo-token",
                },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        expect(vi.mocked(validateD4HCredential).mock.calls).toHaveLength(validateCallsBefore);
        expect(await db.providerCredential.findUnique({ where: { id: tokenId } })).toBeNull();
    });

    it("reports a D4H error that isn't a rejection as BAD_GATEWAY, saving nothing", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce({
            ok: false,
            status: 503,
            statusText: "Service Unavailable",
        });
        const tokenId = ProviderCredentialId.create();

        const error = await makeCaller()
            .createOrganizationAccessToken({
                organizationId: T.org,
                tokenId,
                create: {
                    serverCode: "us",
                    label: "Down",
                    access: "ReadOnly",
                    token: "good-key",
                },
            })
            .catch((e: unknown) => e);

        expect(error).toMatchObject({
            code: "BAD_GATEWAY",
            message: expect.stringContaining("503"),
        });
        expect((error as Error).message).not.toMatch(/rejected/);
        expect(await db.providerCredential.findUnique({ where: { id: tokenId } })).toBeNull();
    });
});

describe("d4hAccessTokensRouter.createPersonalAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        userWithToken: nanoId16(),
        existingToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: credentialData({
                id: T.existingToken,
                organizationId: T.org,
                userId: T.userWithToken,
            }),
        });
    });

    function makeCaller(userId: string = T.user) {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: userId },
                permissions: { organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("never records the raw token in the audit log or returns it", async () => {
        const tokenId = ProviderCredentialId.create();

        const result = await makeCaller().createPersonalAccessToken({
            organizationId: T.org,
            tokenId,
            create: {
                serverCode: "us",
                token: "another-super-secret-key",
            },
        });

        expect(result.created).not.toHaveProperty("token");

        const entries = await db.logEntry.findMany({
            where: { organizationId: T.org },
        });

        expect(entries).toHaveLength(1);
        const changes = entries[0].changes as unknown[];

        expect(JSON.stringify(changes)).not.toContain("another-super-secret-key");
        expect(changes).toContainEqual({ type: "obj_mask", path: ["token"] });
    });

    it("refuses the dev-only demo server without asking D4H", async () => {
        const tokenId = ProviderCredentialId.create();
        const validateCallsBefore = vi.mocked(validateD4HCredential).mock.calls.length;

        await expect(
            makeCaller(nanoId16()).createPersonalAccessToken({
                organizationId: T.org,
                tokenId,
                create: { serverCode: "demo" as D4HServerCode as "ap", token: "demo-token" },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        expect(vi.mocked(validateD4HCredential).mock.calls).toHaveLength(validateCallsBefore);
        expect(await db.providerCredential.findUnique({ where: { id: tokenId } })).toBeNull();
    });

    it("refuses a second personal token in the same organization", async () => {
        const tokenId = ProviderCredentialId.create();

        await expect(
            makeCaller(T.userWithToken).createPersonalAccessToken({
                organizationId: T.org,
                tokenId,
                create: { serverCode: "us", token: "second-key" },
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });

        expect(validateD4HCredential).not.toHaveBeenCalled();
        expect(await db.providerCredential.findUnique({ where: { id: tokenId } })).toBeNull();
    });

    it("rejects a token D4H refuses, saving and logging nothing", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce(rejected);
        const tokenId = ProviderCredentialId.create();
        const logCountBefore = await db.logEntry.count({ where: { organizationId: T.org } });

        await expect(
            makeCaller(nanoId16()).createPersonalAccessToken({
                organizationId: T.org,
                tokenId,
                create: { serverCode: "us", token: "bad-key" },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("401") });

        expect(await db.providerCredential.findUnique({ where: { id: tokenId } })).toBeNull();
        expect(await db.logEntry.count({ where: { organizationId: T.org } })).toBe(logCountBefore);
    });
});

describe("d4hAccessTokensRouter.deleteOrganizationAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        syncToken: ProviderCredentialId.create(),
        nagToken: ProviderCredentialId.create(),
        otherToken: ProviderCredentialId.create(),
        member: nanoId16(),
        personalToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        for (const id of [T.syncToken, T.nagToken, T.otherToken]) {
            await db.providerCredential.create({
                data: credentialData({ id, organizationId: T.org, userId: null }),
            });
        }
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.member }),
        });
        await db.organizationConfig.create({
            data: { organizationId: T.org, key: "integrations.d4h.syncToken", value: T.syncToken },
        });
        await db.organizationConfig.create({
            data: { organizationId: T.org, key: "modules.d4h-nag.d4hTokenId", value: T.nagToken },
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["view", "update"] },
                prisma: db,
            }),
        );
    }

    it("deletes a token that isn't the configured sync token", async () => {
        await makeCaller().deleteOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.otherToken,
        });

        expect(await db.providerCredential.findUnique({ where: { id: T.otherToken } })).toBeNull();
        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.otherToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.otherToken);

        // The sync token's config entry is untouched.
        const config = await db.organizationConfig.findUnique({
            where: {
                organizationId_key: { organizationId: T.org, key: "integrations.d4h.syncToken" },
            },
        });
        expect(config?.value).toBe(T.syncToken);
    });

    it("clears the D4H Attendance Reminders token setting when its token is deleted", async () => {
        const nagConfig = () =>
            db.organizationConfig.findUnique({
                where: {
                    organizationId_key: {
                        organizationId: T.org,
                        key: "modules.d4h-nag.d4hTokenId",
                    },
                },
            });

        // Deleting a different token leaves it alone.
        expect((await nagConfig())?.value).toBe(T.nagToken);

        await makeCaller().deleteOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.nagToken,
        });

        expect(await db.providerCredential.findUnique({ where: { id: T.nagToken } })).toBeNull();
        expect(await nagConfig()).toBeNull();
    });

    it("deletes the sync token and its config entry", async () => {
        await makeCaller().deleteOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.syncToken,
        });

        expect(await db.providerCredential.findUnique({ where: { id: T.syncToken } })).toBeNull();
        expect(
            await db.organizationConfig.findUnique({
                where: {
                    organizationId_key: {
                        organizationId: T.org,
                        key: "integrations.d4h.syncToken",
                    },
                },
            }),
        ).toBeNull();
        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.syncToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.syncToken);
    });

    it("refuses to delete a member's personal token", async () => {
        await expect(
            makeCaller().deleteOrganizationAccessToken({
                organizationId: T.org,
                tokenId: T.personalToken,
            }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        expect(
            await db.providerCredential.findUnique({ where: { id: T.personalToken } }),
        ).not.toBeNull();
    });
});

describe("d4hAccessTokensRouter.deletePersonalAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        personalToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.user }),
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("deletes the caller's token and revalidates every cache keyed on it", async () => {
        await makeCaller().deletePersonalAccessToken({ organizationId: T.org });

        expect(
            await db.providerCredential.findUnique({ where: { id: T.personalToken } }),
        ).toBeNull();
        expect(revalidatePersonalD4HAccessTokenForUser).toHaveBeenCalledWith(T.org, T.user);
        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.personalToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.personalToken);
    });
});

describe("d4hAccessTokensRouter.refreshPersonalAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        userWithoutToken: nanoId16(),
        otherUser: nanoId16(),
        otherUsersToken: ProviderCredentialId.create(),
        personalToken: ProviderCredentialId.create(),
        userWithRejectedToken: nanoId16(),
        rejectedToken: ProviderCredentialId.create(),
    };

    const refreshedMetadata: D4HAccessTokenMetadata = {
        d4HTeams: [
            {
                id: 42,
                title: "Refreshed Team",
                resourceType: "Team",
                permissions: { Equipment: { CREATE: true } },
            },
        ],
        d4HOrganisations: [],
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: {
                ...credentialData({ id: T.personalToken, organizationId: T.org, userId: T.user }),
                status: "Unauthorized",
            },
        });
        await db.providerCredential.create({
            data: credentialData({
                id: T.otherUsersToken,
                organizationId: T.org,
                userId: T.otherUser,
            }),
        });
        await db.providerCredential.create({
            data: {
                ...credentialData({
                    id: T.rejectedToken,
                    organizationId: T.org,
                    userId: T.userWithRejectedToken,
                }),
                metadata: storedMetadata,
            },
        });
    });

    function makeCaller(userId: string = T.user) {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: userId },
                permissions: { organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("throws NOT_FOUND when the caller has no personal token", async () => {
        await expect(
            makeCaller(T.userWithoutToken).refreshPersonalAccessToken({
                organizationId: T.org,
                tokenId: ProviderCredentialId.create(),
            }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        expect(validateD4HCredential).not.toHaveBeenCalled();
    });

    it("throws NOT_FOUND for another user's token without calling D4H", async () => {
        await expect(
            makeCaller().refreshPersonalAccessToken({
                organizationId: T.org,
                tokenId: T.otherUsersToken,
            }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        expect(validateD4HCredential).not.toHaveBeenCalled();
    });

    it("refreshes the requested token and revalidates every cache keyed on it", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce({
            ok: true,
            status: 200,
            statusText: "OK",
            metadata: refreshedMetadata,
        });

        await makeCaller().refreshPersonalAccessToken({
            organizationId: T.org,
            tokenId: T.personalToken,
        });

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.personalToken },
        });
        expect(stored.status).toBe("OK");
        expect(stored.metadata).toEqual({
            provider: "D4H",
            serverCode: "us",
            ...refreshedMetadata,
        });

        const entries = await db.logEntry.findMany({ where: { organizationId: T.org } });
        expect(entries).toHaveLength(1);
        expect(entries[0].objectId).toBe(T.personalToken);

        expect(revalidatePersonalD4HAccessTokenForUser).toHaveBeenCalledWith(T.org, T.user);
        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.personalToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.personalToken);
    });

    it("records a rejected token's status but keeps its metadata", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce(rejected);

        await makeCaller(T.userWithRejectedToken).refreshPersonalAccessToken({
            organizationId: T.org,
            tokenId: T.rejectedToken,
        });

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.rejectedToken },
        });
        expect(stored.status).toBe("Unauthorized");
        expect(stored.metadata).toEqual(storedMetadata);
    });
});

describe("d4hAccessTokensRouter.refreshToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        orgToken: ProviderCredentialId.create(),
        rejectedToken: ProviderCredentialId.create(),
        noStatusTextToken: ProviderCredentialId.create(),
        member: nanoId16(),
        personalToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.orgToken, organizationId: T.org, userId: null }),
        });
        await db.providerCredential.create({
            data: {
                ...credentialData({ id: T.rejectedToken, organizationId: T.org, userId: null }),
                metadata: storedMetadata,
            },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.noStatusTextToken, organizationId: T.org, userId: null }),
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.member }),
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["view", "update"] },
                prisma: db,
            }),
        );
    }

    it("revalidates the cached credential and its D4H API cache", async () => {
        await makeCaller().refreshToken({ organizationId: T.org, tokenId: T.orgToken });

        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.orgToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.orgToken);
    });

    it("records a rejected token's status but keeps its metadata", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce(rejected);

        await makeCaller().refreshToken({ organizationId: T.org, tokenId: T.rejectedToken });

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.rejectedToken },
        });
        expect(stored.status).toBe("Unauthorized");
        expect(stored.metadata).toEqual(storedMetadata);

        const entries = await db.logEntry.findMany({ where: { objectId: T.rejectedToken } });
        expect(entries).toHaveLength(1);
        expect(entries[0].changes).toEqual([
            { type: "obj_mod", path: ["status"], prev: "OK", curr: "Unauthorized" },
        ]);
        expect(entries[0].description).not.toMatch(/Refreshed/);
    });

    it("stores the HTTP status when D4H sends no status text", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce({
            ok: false,
            status: 401,
            statusText: "",
        });

        await makeCaller().refreshToken({ organizationId: T.org, tokenId: T.noStatusTextToken });

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.noStatusTextToken },
        });
        expect(stored.status).toBe("HTTP 401");

        const entries = await db.logEntry.findMany({ where: { objectId: T.noStatusTextToken } });
        expect(entries[0].changes).toEqual([
            { type: "obj_mod", path: ["status"], prev: "OK", curr: "HTTP 401" },
        ]);
    });

    it("leaves the token alone when D4H fails with something other than a rejection", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce({
            ok: false,
            status: 503,
            statusText: "Service Unavailable",
        });
        const before = await db.providerCredential.findUniqueOrThrow({ where: { id: T.orgToken } });
        const entriesBefore = await db.logEntry.count({ where: { objectId: T.orgToken } });

        await expect(
            makeCaller().refreshToken({ organizationId: T.org, tokenId: T.orgToken }),
        ).rejects.toMatchObject({ code: "BAD_GATEWAY" });

        const after = await db.providerCredential.findUniqueOrThrow({ where: { id: T.orgToken } });
        expect(after.status).toBe(before.status);
        expect(after.metadata).toEqual(before.metadata);
        expect(await db.logEntry.count({ where: { objectId: T.orgToken } })).toBe(entriesBefore);
    });

    it("refuses to refresh a member's personal token", async () => {
        await expect(
            makeCaller().refreshToken({ organizationId: T.org, tokenId: T.personalToken }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
});

describe("d4hAccessTokensRouter.replaceOrganizationAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        user: nanoId16(),
        member: nanoId16(),
        orgToken: ProviderCredentialId.create(),
        rejectedToken: ProviderCredentialId.create(),
        undecryptableToken: ProviderCredentialId.create(),
        otherOrgToken: ProviderCredentialId.create(),
        personalToken: ProviderCredentialId.create(),
    };

    const replacedMetadata: D4HAccessTokenMetadata = {
        d4HTeams: [
            {
                id: 99,
                title: "Replaced Team",
                resourceType: "Team",
                permissions: { Equipment: { CREATE: true } },
            },
        ],
        d4HOrganisations: [],
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        for (const [id, name] of [
            [T.org, "Acme"],
            [T.otherOrg, "Other"],
        ]) {
            await db.organization.create({
                data: { id, name, slug: id, createdAt: new Date() },
            });
        }
        await db.providerCredential.create({
            data: {
                ...credentialData({ id: T.orgToken, organizationId: T.org, userId: null }),
                label: "Sync token",
                status: "Unauthorized",
            },
        });
        await db.providerCredential.create({
            data: {
                ...credentialData({ id: T.rejectedToken, organizationId: T.org, userId: null }),
                metadata: storedMetadata,
            },
        });
        await db.providerCredential.create({
            data: {
                ...credentialData({
                    id: T.undecryptableToken,
                    organizationId: T.org,
                    userId: null,
                }),
                token: "garbled-ciphertext",
            },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.otherOrgToken, organizationId: T.otherOrg, userId: null }),
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.member }),
        });
    });

    function makeCaller(
        permissions: { organization: ("view" | "update")[] } = {
            organization: ["view", "update"],
        },
    ) {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: T.user }, permissions, prisma: db }),
        );
    }

    it("throws FORBIDDEN without organization update", async () => {
        await expect(
            makeCaller({ organization: ["view"] }).replaceOrganizationAccessToken({
                organizationId: T.org,
                tokenId: T.orgToken,
                token: "new-secret",
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });

        expect(validateD4HCredential).not.toHaveBeenCalled();
    });

    it("throws NOT_FOUND for another organization's token or a personal token", async () => {
        for (const tokenId of [T.otherOrgToken, T.personalToken]) {
            await expect(
                makeCaller().replaceOrganizationAccessToken({
                    organizationId: T.org,
                    tokenId,
                    token: "new-secret",
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        }

        expect(validateD4HCredential).not.toHaveBeenCalled();
    });

    it("validates the new value, stores it with fresh status and metadata, and keeps the id", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce({
            ok: true,
            status: 200,
            statusText: "OK",
            metadata: replacedMetadata,
        });

        await makeCaller().replaceOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.orgToken,
            token: "brand-new-secret",
        });

        // Validated with the new value and the record's own fields.
        expect(validateD4HCredential).toHaveBeenCalledWith(
            expect.objectContaining({
                id: T.orgToken,
                label: "Sync token",
                access: "ReadOnly",
                serverCode: "us",
                token: "brand-new-secret",
            }),
        );

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.orgToken },
        });
        expect(stored.token).toBe("encrypted:brand-new-secret");
        expect(stored.status).toBe("OK");
        expect(stored.label).toBe("Sync token");
        expect(stored.access).toBe("ReadOnly");
        expect(stored.metadata).toEqual({ provider: "D4H", serverCode: "us", ...replacedMetadata });

        const entries = await db.logEntry.findMany({ where: { objectId: T.orgToken } });
        expect(entries).toHaveLength(1);
        expect(entries[0].action).toBe("Update");
        expect(entries[0].description).toBe("Replaced the D4H access token value.");
        expect(entries[0].changes).toEqual([
            { type: "obj_mask", path: ["token"] },
            { type: "obj_mod", path: ["status"], prev: "Unauthorized", curr: "OK" },
        ]);
        expect(JSON.stringify(entries[0])).not.toContain("brand-new-secret");

        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.orgToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.orgToken);
    });

    it("rejects a value D4H refuses, saving and logging nothing", async () => {
        vi.mocked(validateD4HCredential).mockResolvedValueOnce(rejected);
        const before = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.rejectedToken },
        });

        await expect(
            makeCaller().replaceOrganizationAccessToken({
                organizationId: T.org,
                tokenId: T.rejectedToken,
                token: "bad-key",
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        const after = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.rejectedToken },
        });
        expect(after).toEqual(before);
        expect(await db.logEntry.count({ where: { objectId: T.rejectedToken } })).toBe(0);
    });

    it("replaces a token whose stored value can't be decrypted", async () => {
        await makeCaller().replaceOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.undecryptableToken,
            token: "fixed-secret",
        });

        expect(decryptDBValue).not.toHaveBeenCalled();
        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.undecryptableToken },
        });
        expect(stored.token).toBe("encrypted:fixed-secret");
    });
});

describe("d4hAccessTokensRouter.updateOrganizationAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        user: nanoId16(),
        member: nanoId16(),
        orgToken: ProviderCredentialId.create(),
        labelOnlyToken: ProviderCredentialId.create(),
        otherOrgToken: ProviderCredentialId.create(),
        personalToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        for (const [id, name] of [
            [T.org, "Acme"],
            [T.otherOrg, "Other"],
        ]) {
            await db.organization.create({
                data: { id, name, slug: id, createdAt: new Date() },
            });
        }
        for (const id of [T.orgToken, T.labelOnlyToken]) {
            await db.providerCredential.create({
                data: credentialData({ id, organizationId: T.org, userId: null }),
            });
        }
        await db.providerCredential.create({
            data: credentialData({ id: T.otherOrgToken, organizationId: T.otherOrg, userId: null }),
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.member }),
        });
    });

    function makeCaller(
        permissions: { organization: ("view" | "update")[] } = {
            organization: ["view", "update"],
        },
    ) {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: T.user }, permissions, prisma: db }),
        );
    }

    it("throws FORBIDDEN without organization update", async () => {
        await expect(
            makeCaller({ organization: ["view"] }).updateOrganizationAccessToken({
                organizationId: T.org,
                tokenId: T.orgToken,
                patch: { access: "ReadWrite" },
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("throws NOT_FOUND for another organization's token or a personal token", async () => {
        for (const tokenId of [T.otherOrgToken, T.personalToken]) {
            await expect(
                makeCaller().updateOrganizationAccessToken({
                    organizationId: T.org,
                    tokenId,
                    patch: { label: "Hijacked" },
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            const stored = await db.providerCredential.findUniqueOrThrow({
                where: { id: tokenId },
            });
            expect(stored.label).toBe("Seeded token");
        }
    });

    it("updates the label and access, logs the diff, and revalidates the credential", async () => {
        const result = await makeCaller().updateOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.orgToken,
            patch: { label: "Renamed", access: "ReadWrite" },
        });

        expect(result).toMatchObject({ id: T.orgToken, label: "Renamed", access: "ReadWrite" });
        expect(result).not.toHaveProperty("token");

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.orgToken },
        });
        expect(stored.label).toBe("Renamed");
        expect(stored.access).toBe("ReadWrite");
        expect(stored.token).toBe("encrypted:seeded-secret");

        const entries = await db.logEntry.findMany({ where: { objectId: T.orgToken } });
        expect(entries).toHaveLength(1);
        expect(entries[0].action).toBe("Update");
        expect(entries[0].changes).toEqual(
            expect.arrayContaining([
                { type: "obj_mod", path: ["label"], prev: "Seeded token", curr: "Renamed" },
                { type: "obj_mod", path: ["access"], prev: "ReadOnly", curr: "ReadWrite" },
            ]),
        );
        expect(JSON.stringify(entries[0])).not.toContain("seeded-secret");

        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.orgToken);
    });

    it("rejects an empty patch or a blank label", async () => {
        for (const patch of [{}, { label: "" }]) {
            await expect(
                makeCaller().updateOrganizationAccessToken({
                    organizationId: T.org,
                    tokenId: T.orgToken,
                    patch,
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        }
    });

    it("logs only the fields in the patch", async () => {
        await makeCaller().updateOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.labelOnlyToken,
            patch: { label: "Only the label" },
        });

        const entries = await db.logEntry.findMany({ where: { objectId: T.labelOnlyToken } });
        expect(entries[0].changes).toEqual([
            { type: "obj_mod", path: ["label"], prev: "Seeded token", curr: "Only the label" },
        ]);
    });
});

describe("d4hAccessTokensRouter.replacePersonalAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        otherUser: nanoId16(),
        personalToken: ProviderCredentialId.create(),
        otherUsersToken: ProviderCredentialId.create(),
        orgToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.user }),
        });
        await db.providerCredential.create({
            data: credentialData({
                id: T.otherUsersToken,
                organizationId: T.org,
                userId: T.otherUser,
            }),
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.orgToken, organizationId: T.org, userId: null }),
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("throws NOT_FOUND for another user's token or an organization token", async () => {
        for (const tokenId of [T.otherUsersToken, T.orgToken]) {
            await expect(
                makeCaller().replacePersonalAccessToken({
                    organizationId: T.org,
                    tokenId,
                    token: "new-secret",
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            const stored = await db.providerCredential.findUniqueOrThrow({
                where: { id: tokenId },
            });
            expect(stored.token).toBe("encrypted:seeded-secret");
        }

        expect(validateD4HCredential).not.toHaveBeenCalled();
    });

    it("stores the new value, logs the change masked, and revalidates the caches", async () => {
        await makeCaller().replacePersonalAccessToken({
            organizationId: T.org,
            tokenId: T.personalToken,
            token: "brand-new-secret",
        });

        expect(validateD4HCredential).toHaveBeenCalledWith(
            expect.objectContaining({
                id: T.personalToken,
                access: "ReadWrite",
                token: "brand-new-secret",
            }),
        );

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.personalToken },
        });
        expect(stored.token).toBe("encrypted:brand-new-secret");

        const entries = await db.logEntry.findMany({ where: { objectId: T.personalToken } });
        expect(entries).toHaveLength(1);
        expect(entries[0].action).toBe("Update");
        expect(entries[0].changes).toEqual([{ type: "obj_mask", path: ["token"] }]);
        expect(JSON.stringify(entries[0])).not.toContain("brand-new-secret");

        expect(revalidatePersonalD4HAccessTokenForUser).toHaveBeenCalledWith(T.org, T.user);
        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.personalToken);
        expect(revalidateD4HApiCache).toHaveBeenCalledWith(T.personalToken);
    });
});

describe("d4hAccessTokensRouter.updatePersonalAccessToken", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        otherUser: nanoId16(),
        personalToken: ProviderCredentialId.create(),
        otherUsersToken: ProviderCredentialId.create(),
        orgToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.user }),
        });
        await db.providerCredential.create({
            data: credentialData({
                id: T.otherUsersToken,
                organizationId: T.org,
                userId: T.otherUser,
            }),
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.orgToken, organizationId: T.org, userId: null }),
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("throws NOT_FOUND for another user's token or an organization token", async () => {
        for (const tokenId of [T.otherUsersToken, T.orgToken]) {
            await expect(
                makeCaller().updatePersonalAccessToken({
                    organizationId: T.org,
                    tokenId,
                    patch: { label: "Hijacked" },
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            const stored = await db.providerCredential.findUniqueOrThrow({
                where: { id: tokenId },
            });
            expect(stored.label).toBe("Seeded token");
        }
    });

    it("updates the label, logs the diff without the token, and revalidates the caches", async () => {
        const result = await makeCaller().updatePersonalAccessToken({
            organizationId: T.org,
            tokenId: T.personalToken,
            patch: { label: "My token" },
        });

        expect(result).toMatchObject({ id: T.personalToken, label: "My token" });
        expect(result).not.toHaveProperty("token");

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.personalToken },
        });
        expect(stored.label).toBe("My token");
        expect(stored.access).toBe("ReadWrite");

        const entries = await db.logEntry.findMany({ where: { objectId: T.personalToken } });
        expect(entries).toHaveLength(1);
        expect(entries[0].action).toBe("Update");
        expect(entries[0].changes).toEqual([
            { type: "obj_mod", path: ["label"], prev: "Seeded token", curr: "My token" },
        ]);
        expect(JSON.stringify(entries[0])).not.toContain("seeded-secret");

        expect(revalidatePersonalD4HAccessTokenForUser).toHaveBeenCalledWith(T.org, T.user);
        expect(revalidateD4HAccessToken).toHaveBeenCalledWith(T.personalToken);
    });

    it("rejects an access change, which leaves nothing to update", async () => {
        await expect(
            makeCaller().updatePersonalAccessToken({
                organizationId: T.org,
                tokenId: T.personalToken,
                // @ts-expect-error -- personal tokens have no access setting
                patch: { access: "ReadOnly" },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });

        const stored = await db.providerCredential.findUniqueOrThrow({
            where: { id: T.personalToken },
        });
        expect(stored.access).toBe("ReadWrite");
    });

    it("rejects a blank label", async () => {
        await expect(
            makeCaller().updatePersonalAccessToken({
                organizationId: T.org,
                tokenId: T.personalToken,
                patch: { label: "" },
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
});

describe("d4hAccessTokensRouter queries never return the token", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        orgToken: ProviderCredentialId.create(),
        personalToken: ProviderCredentialId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme Rescue", slug: "acme", createdAt: new Date() },
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.orgToken, organizationId: T.org, userId: null }),
        });
        await db.providerCredential.create({
            data: credentialData({ id: T.personalToken, organizationId: T.org, userId: T.user }),
        });
    });

    function makeCaller() {
        return d4hAccessTokensRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { organization: ["view", "update"] },
                prisma: db,
            }),
        );
    }

    it("getOrganizationAccessToken", async () => {
        const result = await makeCaller().getOrganizationAccessToken({
            organizationId: T.org,
            tokenId: T.orgToken,
        });

        expect(result.id).toBe(T.orgToken);
        expect(result).not.toHaveProperty("token");
    });

    it("getPersonalAccessToken", async () => {
        const result = await makeCaller().getPersonalAccessToken({ organizationId: T.org });

        expect(result?.id).toBe(T.personalToken);
        expect(result).not.toHaveProperty("token");
    });

    it("listOrganizationAccessTokens", async () => {
        const result = await makeCaller().listOrganizationAccessTokens({ organizationId: T.org });

        expect(result.map((token) => token.id)).toEqual([T.orgToken]);
        for (const token of result) expect(token).not.toHaveProperty("token");
    });

    it("listPersonalAccessTokens", async () => {
        const result = await makeCaller().listPersonalAccessTokens();

        expect(result.map((token) => token.id)).toEqual([T.personalToken]);
        for (const token of result) expect(token).not.toHaveProperty("token");
    });
});
