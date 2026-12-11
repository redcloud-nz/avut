/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";

import { TRPCError } from "@trpc/server";

import { hasAnyRoleWithPermissions, type Permissions, type Role } from "@/lib/permissions";
import { LogEntryId, LogEntryObjectId, LogObjectType } from "@/lib/schemas/log-entry";
import { OrganizationId } from "@/lib/schemas/organization";
import { OrganizationNoteId } from "@/lib/schemas/organization-note";
import { PersonId } from "@/lib/schemas/person";
import { UserId } from "@/lib/schemas/user";
import { UserNoteId } from "@/lib/schemas/user-note";
import * as ObjectHistory from "@/server/services/object-history";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { assertHasPermissionResult } from "../permissions";

import { historyRouter } from "./history-router";

// Wrap the real service so the tests can read the `relatedTypes` the router works out.
vi.mock("@/server/services/object-history", async (importOriginal) => {
    const actual = await importOriginal<typeof ObjectHistory>();
    return { ...actual, list: vi.fn(actual.list) };
});

describe("history.listObjectHistory", () => {
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        person: PersonId.create(),
        note: OrganizationNoteId.create(),
        tokenId: "d4h-token-id",
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await db.person.create({
            data: {
                id: T.person,
                organizationId: T.org,
                name: "Pat Person",
                email: "pat@example.com",
            },
        });
        await db.logEntry.create({
            data: {
                id: LogEntryId.create(),
                scope: "organization",
                organizationId: T.org,
                sequence: 1,
                action: "Create",
                objectType: "Person",
                objectId: T.person,
                actorLabel: "Una User <una@example.com>",
                changes: [],
                objects: {
                    create: [
                        {
                            id: LogEntryObjectId.create(),
                            objectType: "Person",
                            objectId: T.person,
                            role: "primary",
                        },
                    ],
                },
            },
        });
        await db.logEntry.create({
            data: {
                id: LogEntryId.create(),
                scope: "organization",
                organizationId: T.org,
                sequence: 2,
                action: "Create",
                objectType: "OrganizationNote",
                objectId: T.note,
                actorLabel: "Una User <una@example.com>",
                changes: [],
                objects: {
                    create: [
                        {
                            id: LogEntryObjectId.create(),
                            objectType: "OrganizationNote",
                            objectId: T.note,
                            role: "primary",
                        },
                    ],
                },
            },
        });
    });

    /** A caller holding exactly `role`, authorized by the real role definition. */
    /** A caller holding `role`, less any permission on the `without` statement. */
    function makeCaller(role: Role, without?: keyof Permissions) {
        return historyRouter.createCaller({
            ...createAuthenticatedMockContext({ user: { id: T.user }, prisma: db }),
            hasPermission: async (_organizationId, required) =>
                assertHasPermissionResult(
                    {
                        success:
                            !(without && required[without]?.length) &&
                            hasAnyRoleWithPermissions([role], required),
                    },
                    required,
                ),
        });
    }

    /** The `relatedTypes` the router handed the service on its most recent call. */
    function lastRelatedTypes() {
        const calls = vi.mocked(ObjectHistory.list).mock.calls;
        return calls[calls.length - 1][1].relatedTypes;
    }

    const personInput = {
        organizationId: T.org,
        objectType: "Person",
        objectId: T.person,
    } as const;
    const tokenInput = {
        organizationId: T.org,
        objectType: "D4HAccessToken",
        objectId: T.tokenId,
    } as const;

    it("lets a member read a Person's history", async () => {
        const page = await makeCaller("member").listObjectHistory(personInput);

        expect(page.entries.map((entry) => entry.objectId)).toEqual([T.person]);
        expect(page.nextCursor).toBeNull();
    });

    it("refuses a member a D4H access token's history", async () => {
        await expect(makeCaller("member").listObjectHistory(tokenInput)).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        expect(ObjectHistory.list).not.toHaveBeenCalled();
    });

    it("lets an admin read both", async () => {
        const caller = makeCaller("admin");

        await expect(caller.listObjectHistory(personInput)).resolves.toMatchObject({
            entries: [expect.objectContaining({ objectId: T.person })],
        });
        await expect(caller.listObjectHistory(tokenInput)).resolves.toEqual({
            entries: [],
            nextCursor: null,
            names: { Person: {}, Skill: {}, SkillGroup: {}, SkillPackage: {}, Team: {} },
        });
    });

    const noteInput = {
        organizationId: T.org,
        objectType: "OrganizationNote",
        objectId: T.note,
    } as const;

    it("lets a member read an OrganizationNote's history", async () => {
        const page = await makeCaller("member").listObjectHistory(noteInput);

        expect(page.entries.map((entry) => entry.objectId)).toEqual([T.note]);
    });

    it("refuses an OrganizationNote's history to a caller without organizationNote:view", async () => {
        // Every role holds `organizationNote:view`, so deny just that on top of `member`.
        const caller = historyRouter.createCaller({
            ...createAuthenticatedMockContext({ user: { id: T.user }, prisma: db }),
            hasPermission: async (_organizationId, required) => {
                if (required.organizationNote) throw new TRPCError({ code: "FORBIDDEN" });
                assertHasPermissionResult(
                    { success: hasAnyRoleWithPermissions(["member"], required) },
                    required,
                );
            },
        });

        await expect(caller.listObjectHistory(noteInput)).rejects.toMatchObject({
            code: "FORBIDDEN",
        });
        expect(ObjectHistory.list).not.toHaveBeenCalled();
    });

    it("leaves out OrganizationNote for a caller without organizationNote:view", async () => {
        const caller = historyRouter.createCaller({
            ...createAuthenticatedMockContext({ user: { id: T.user }, prisma: db }),
            hasPermission: async (_organizationId, required) => {
                if (required.organizationNote) throw new TRPCError({ code: "FORBIDDEN" });
                assertHasPermissionResult(
                    { success: hasAnyRoleWithPermissions(["member"], required) },
                    required,
                );
            },
        });

        await caller.listObjectHistory(personInput);

        expect(lastRelatedTypes()).not.toContain("OrganizationNote");
    });

    it("rejects an object type with no History page", async () => {
        await expect(
            makeCaller("admin").listObjectHistory({
                organizationId: T.org,
                // @ts-expect-error — not a key of `HistoryObjects`
                objectType: "I3Template",
                objectId: "some-template",
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("gives an admin every related type but the registry types it can't view", async () => {
        await makeCaller("admin").listObjectHistory(personInput);

        // `admin` holds neither `skillCheckSession:view` nor `skillPackage:view`, which gates
        // `Skill` and `SkillGroup` as well as `SkillPackage`, nor `i3Bundle:view`.
        const expected = LogObjectType.values.filter(
            (type) =>
                type !== "I3Bundle" &&
                type !== "SkillCheckSession" &&
                type !== "Skill" &&
                type !== "SkillGroup" &&
                type !== "SkillPackage",
        );
        expect([...lastRelatedTypes()].sort()).toEqual([...expected].sort());
    });

    it.each(["Skill", "SkillGroup"] as const)(
        "lets a skills-author read a %s's history and refuses an admin",
        async (objectType) => {
            const input = { organizationId: T.org, objectType, objectId: "some-record" };

            await expect(makeCaller("skills-author").listObjectHistory(input)).resolves.toEqual({
                entries: [],
                nextCursor: null,
                names: { Person: {}, Skill: {}, SkillGroup: {}, SkillPackage: {}, Team: {} },
            });
            vi.mocked(ObjectHistory.list).mockClear();

            // `admin` lacks `skillPackage:view`.
            await expect(makeCaller("admin").listObjectHistory(input)).rejects.toMatchObject({
                code: "FORBIDDEN",
            });
            expect(ObjectHistory.list).not.toHaveBeenCalled();
        },
    );

    it("gates a registry type missing from RelatedEntryPermissions by its page permission", async () => {
        await makeCaller("member").listObjectHistory(personInput);

        const relatedTypes = lastRelatedTypes();
        expect(relatedTypes).not.toContain("SkillCheckSession");
        expect(relatedTypes).not.toContain("D4HAccessToken");
        // A type in neither map still passes through.
        expect(relatedTypes).toContain("I3Template");
    });

    it("rethrows an error other than FORBIDDEN from a related-type check", async () => {
        const caller = historyRouter.createCaller({
            ...createAuthenticatedMockContext({ user: { id: T.user }, prisma: db }),
            hasPermission: async (_organizationId, required) => {
                // Only the `OrganizationMembership` related-type check asks for `member`.
                if (required.member) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
                assertHasPermissionResult(
                    { success: hasAnyRoleWithPermissions(["admin"], required) },
                    required,
                );
            },
        });

        await expect(caller.listObjectHistory(personInput)).rejects.toMatchObject({
            code: "INTERNAL_SERVER_ERROR",
        });
        expect(ObjectHistory.list).not.toHaveBeenCalled();
    });

    it("leaves out OrganizationMembership for a caller without member:view", async () => {
        await makeCaller("skills-assessor").listObjectHistory(personInput);

        const relatedTypes = lastRelatedTypes();
        expect(relatedTypes).not.toContain("OrganizationMembership");
        expect(relatedTypes).toEqual(
            expect.arrayContaining(["Person", "Team", "TeamMembership", "SkillCheckSession"]),
        );
    });

    // Every role with person:view has team:view too, so one is taken away.
    it("leaves out TeamMembership and Team for a caller without team:view", async () => {
        await makeCaller("i3-editor", "team").listObjectHistory(personInput);

        const relatedTypes = lastRelatedTypes();
        expect(relatedTypes).not.toContain("TeamMembership");
        expect(relatedTypes).not.toContain("Team");
        expect(relatedTypes).toEqual(expect.arrayContaining(["Person", "OrganizationMembership"]));
    });
});

describe("history.listOwnObjectHistory", () => {
    const T = {
        org: OrganizationId.create(),
        owner: UserId.create(),
        other: UserId.create(),
        note: UserNoteId.create(),
        otherNote: UserNoteId.create(),
    };

    const db = createMockPrisma();

    async function log(entry: {
        sequence: number;
        objectId: string;
        scope: "user" | "organization";
        ownerId?: UserId;
        organizationId?: OrganizationId;
    }) {
        await db.logEntry.create({
            data: {
                id: LogEntryId.create(),
                action: "Create",
                objectType: "UserNote",
                changes: [],
                ...entry,
                objects: {
                    create: [
                        {
                            id: LogEntryObjectId.create(),
                            objectType: "UserNote",
                            objectId: entry.objectId,
                            role: "primary",
                        },
                    ],
                },
            },
        });
    }

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Acme", slug: "acme", createdAt: new Date() },
        });
        await log({ sequence: 1, objectId: T.note, scope: "user", ownerId: T.owner });
        await log({ sequence: 2, objectId: T.otherNote, scope: "user", ownerId: T.other });
        // The owner's note id, in an organization's log.
        await log({ sequence: 3, objectId: T.note, scope: "organization", organizationId: T.org });
    });

    function makeCaller(userId: UserId) {
        return historyRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: userId }, prisma: db }),
        );
    }

    it("lets the owner read their UserNote's history", async () => {
        const page = await makeCaller(T.owner).listOwnObjectHistory({
            objectType: "UserNote",
            objectId: T.note,
        });

        expect(page.entries.map((entry) => entry.sequence)).toEqual([1]);
        expect(page.nextCursor).toBeNull();
    });

    it("returns no entries for another user's note", async () => {
        const page = await makeCaller(T.owner).listOwnObjectHistory({
            objectType: "UserNote",
            objectId: T.otherNote,
        });

        expect(page.entries).toEqual([]);
    });

    it("never returns org-scoped entries", async () => {
        const page = await makeCaller(T.owner).listOwnObjectHistory({
            objectType: "UserNote",
            objectId: T.note,
        });

        expect(page.entries.map((entry) => entry.sequence)).not.toContain(3);
    });

    it("rejects an org object type", async () => {
        await expect(
            makeCaller(T.owner).listOwnObjectHistory({
                // @ts-expect-error — not an `OwnHistoryObjectType`
                objectType: "OrganizationNote",
                objectId: T.note,
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
});
