/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { nanoId16 } from "@/lib/id";
import type { Permissions } from "@/lib/permissions";
import { OrganizationId } from "@/lib/schemas/organization";
import type { OrganizationRole } from "@/lib/schemas/organization-role";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { teamUsersRouter } from "./team-users-router";

// `revalidateTag` needs a Next.js request store; granting with changed roles calls this.
vi.mock("@/server/cache/organization-user-revalidate", () => ({
    organizationUserCacheTag: (id: string) => `organization-user-${id}`,
    revalidateOrganizationUser: vi.fn(async () => {}),
}));

// `organizationProcedure` always folds in `organization: ["view"]`, and the mock's
// `hasPermission` checks statements literally, so each fixture spells out its grants.
const MEMBER: Permissions = { organization: ["view"], member: ["view"] };
const ADMIN: Permissions = { organization: ["view"], member: ["view", "update"] };

describe("teamUsersRouter", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        team: TeamId.create(),
        rolesTeam: TeamId.create(),
        archivedTeam: TeamId.create(),
        outsiderTeam: TeamId.create(),
        admin: UserId.create(),
        member: UserId.create(),
        alice: UserId.create(),
        bob: UserId.create(),
        carol: UserId.create(),
        dan: UserId.create(),
        erin: UserId.create(),
        fay: UserId.create(),
        gus: UserId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        for (const id of [T.org, T.otherOrg]) {
            await db.organization.create({
                data: { id, name: id, slug: id, createdAt: new Date() },
            });
        }
        for (const [id, name] of [
            [T.admin, "Admin"],
            [T.member, "Member"],
            [T.alice, "Alice"],
        ] as const) {
            await db.user.create({
                data: { id, name, email: `${name.toLowerCase()}@example.com` },
            });
            await db.organizationUser.create({
                data: { id: nanoId16(), organizationId: T.org, userId: id },
            });
        }
        // Users for the grant-with-roles cases (on `rolesTeam`), each with their own stored role.
        for (const [id, name, role] of [
            [T.bob, "Bob", "member"],
            [T.carol, "Carol", "member"],
            [T.dan, "Dan", "member"],
            [T.erin, "Erin", "admin,member"],
            [T.fay, "Fay", "member"],
            [T.gus, "Gus", "member"],
        ] as const) {
            await db.user.create({
                data: { id, name, email: `${name.toLowerCase()}@example.com` },
            });
            await db.organizationUser.create({
                data: { id: nanoId16(), organizationId: T.org, userId: id, role },
            });
        }
        for (const [id, organizationId, name, status] of [
            [T.team, T.org, "Rescue", "Active"],
            [T.rolesTeam, T.org, "Logistics", "Active"],
            [T.archivedTeam, T.org, "Alpine", "Archived"],
            [T.outsiderTeam, T.otherOrg, "Outsider", "Active"],
        ] as const) {
            await db.team.create({
                data: { id, organizationId, name, status, tags: [], properties: {} },
            });
        }
    });

    function makeCaller(userId: UserId, permissions: Permissions) {
        return teamUsersRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: userId }, permissions, prisma: db }),
        );
    }

    describe("permissions", () => {
        it("refuses grantTeamAccess without member: update", async () => {
            await expect(
                makeCaller(T.member, MEMBER).grantTeamAccess({
                    organizationId: T.org,
                    teamId: T.team,
                    userId: T.member,
                }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
        });

        it("refuses revokeTeamAccess without member: update", async () => {
            await expect(
                makeCaller(T.member, MEMBER).revokeTeamAccess({
                    organizationId: T.org,
                    teamId: T.team,
                    userId: T.member,
                }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
        });
    });

    describe("grant, list and revoke", () => {
        it("lets an admin grant access, shown in both lists", async () => {
            await makeCaller(T.admin, ADMIN).grantTeamAccess({
                organizationId: T.org,
                teamId: T.team,
                userId: T.alice,
            });

            const teamUsers = await makeCaller(T.member, MEMBER).listTeamUsers({
                organizationId: T.org,
                teamId: T.team,
            });
            expect(teamUsers.map((row) => row.userId)).toEqual([T.alice]);

            const userTeams = await makeCaller(T.member, MEMBER).listUserTeams({
                organizationId: T.org,
                userId: T.alice,
            });
            expect(userTeams.map((row) => row.team.id)).toEqual([T.team]);

            const grantable = await makeCaller(T.member, MEMBER).listGrantableUsers({
                organizationId: T.org,
                teamId: T.team,
            });
            // The grant-with-roles users are members too; Alice is the one left out.
            const grantableIds = grantable.map((row) => row.id);
            expect(grantableIds).toEqual(expect.arrayContaining([T.admin, T.member]));
            expect(grantableIds).not.toContain(T.alice);
        });

        it("maps a repeat grant to CONFLICT", async () => {
            await expect(
                makeCaller(T.admin, ADMIN).grantTeamAccess({
                    organizationId: T.org,
                    teamId: T.team,
                    userId: T.alice,
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it("lets an admin revoke access", async () => {
            await makeCaller(T.admin, ADMIN).revokeTeamAccess({
                organizationId: T.org,
                teamId: T.team,
                userId: T.alice,
            });

            const teamUsers = await makeCaller(T.member, MEMBER).listTeamUsers({
                organizationId: T.org,
                teamId: T.team,
            });
            expect(teamUsers).toEqual([]);
        });
    });

    describe("domain errors", () => {
        it("maps an archived team to CONFLICT", async () => {
            await expect(
                makeCaller(T.admin, ADMIN).grantTeamAccess({
                    organizationId: T.org,
                    teamId: T.archivedTeam,
                    userId: T.alice,
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it("maps a team in another organization to NOT_FOUND", async () => {
            await expect(
                makeCaller(T.admin, ADMIN).grantTeamAccess({
                    organizationId: T.org,
                    teamId: T.outsiderTeam,
                    userId: T.alice,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            await expect(
                makeCaller(T.member, MEMBER).listTeamUsers({
                    organizationId: T.org,
                    teamId: T.outsiderTeam,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            await expect(
                makeCaller(T.member, MEMBER).listGrantableUsers({
                    organizationId: T.org,
                    teamId: T.outsiderTeam,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("maps revoking a grant that doesn't exist to NOT_FOUND", async () => {
            await expect(
                makeCaller(T.admin, ADMIN).revokeTeamAccess({
                    organizationId: T.org,
                    teamId: T.team,
                    userId: T.member,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });
    });

    describe("grant with roles", () => {
        async function storedRole(userId: UserId) {
            const row = await db.organizationUser.findFirst({
                where: { organizationId: T.org, userId },
            });
            return row?.role;
        }

        async function roleEntries(userId: UserId) {
            const row = await db.organizationUser.findFirst({
                where: { organizationId: T.org, userId },
            });
            return db.logEntry.findMany({
                where: { objectType: "OrganizationMembership", objectId: row?.id },
            });
        }

        async function hasGrant(userId: UserId) {
            const grant = await db.teamUser.findUnique({
                where: { teamId_userId: { teamId: T.rolesTeam, userId } },
            });
            return grant !== null;
        }

        function grant(userId: UserId, roles?: OrganizationRole[]) {
            return makeCaller(T.admin, ADMIN).grantTeamAccess({
                organizationId: T.org,
                teamId: T.rolesTeam,
                userId,
                roles,
            });
        }

        it("grants without touching roles when none are given", async () => {
            await grant(T.bob);

            expect(await hasGrant(T.bob)).toBe(true);
            expect(await storedRole(T.bob)).toBe("member");
            expect(await roleEntries(T.bob)).toEqual([]);
        });

        it("grants without a role write when the roles are unchanged", async () => {
            await grant(T.carol, ["member"]);

            expect(await hasGrant(T.carol)).toBe(true);
            expect(await storedRole(T.carol)).toBe("member");
            expect(await roleEntries(T.carol)).toEqual([]);
        });

        it("grants and writes the roles when they changed", async () => {
            await grant(T.dan, ["member", "skills-assessor"]);

            expect(await hasGrant(T.dan)).toBe(true);
            expect(await storedRole(T.dan)).toBe("member,skills-assessor");
            expect(await roleEntries(T.dan)).toHaveLength(1);
        });

        it("reads a stored covered role sent back as its form defaults as unchanged", async () => {
            await grant(T.erin, ["admin"]);

            expect(await hasGrant(T.erin)).toBe(true);
            expect(await storedRole(T.erin)).toBe("admin,member");
            expect(await roleEntries(T.erin)).toEqual([]);
        });

        it("refuses an empty role set for a non-owner, granting nothing", async () => {
            await expect(grant(T.fay, [])).rejects.toMatchObject({ code: "BAD_REQUEST" });

            expect(await hasGrant(T.fay)).toBe(false);
            expect(await storedRole(T.fay)).toBe("member");
        });

        describe("when the role write fails", () => {
            afterEach(() => {
                vi.restoreAllMocks();
            });

            it("rolls back the grant and its log entry with it", async () => {
                // Fails only when the transaction awaits it, after the grant's own writes, as a
                // real PrismaPromise would.
                vi.spyOn(db.organizationUser, "update").mockImplementationOnce(
                    () =>
                        ({
                            then: (_resolve: unknown, reject: (error: Error) => void) =>
                                reject(new Error("connection lost")),
                        }) as never,
                );

                await expect(grant(T.gus, ["member", "i3-editor"])).rejects.toThrow();

                expect(await hasGrant(T.gus)).toBe(false);
                expect(await storedRole(T.gus)).toBe("member");
                expect(
                    await db.logEntry.findMany({ where: { objectType: "TeamUser" } }),
                ).not.toContainEqual(
                    expect.objectContaining({ description: expect.stringContaining("Gus") }),
                );
            });
        });
    });
});
