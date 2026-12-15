/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";

import { NotFoundError, ValidationError } from "@/lib/errors";
import { OrganizationId } from "@/lib/schemas/organization";
import { OrganizationUserId } from "@/lib/schemas/organization-user";
import { UserId } from "@/lib/schemas/user";
import { revalidateOrganizationUser } from "@/server/cache/organization-user-revalidate";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import * as OrganizationMembers from "./organization-members";

// `revalidateTag` needs a Next.js request store; the service's contract is that it calls this.
vi.mock("@/server/cache/organization-user-revalidate", () => ({
    organizationUserCacheTag: (id: string) => `organization-user-${id}`,
    revalidateOrganizationUser: vi.fn(async () => {}),
}));

describe("organization-members", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        admin: UserId.create(),
        member: UserId.create(),
        owner: UserId.create(),
        soleOwner: UserId.create(),
        covered: UserId.create(),
        outsider: UserId.create(),
        memberRow: OrganizationUserId.create(),
        ownerRow: OrganizationUserId.create(),
        soleOwnerRow: OrganizationUserId.create(),
    };

    const db = createMockPrisma();

    function ctx() {
        return createOrganizationMockContext({
            organizationId: T.org,
            user: { id: T.admin },
            permissions: {},
            prisma: db,
        });
    }

    async function storedRole(userId: UserId) {
        const row = await db.organizationUser.findFirst({
            where: { organizationId: T.org, userId },
        });
        return row?.role;
    }

    beforeAll(async () => {
        for (const id of [T.org, T.otherOrg]) {
            await db.organization.create({
                data: { id, name: id, slug: id, createdAt: new Date() },
            });
        }
        for (const [id, organizationId, rowId, role] of [
            [T.admin, T.org, OrganizationUserId.create(), "admin"],
            [T.member, T.org, T.memberRow, "member"],
            [T.owner, T.org, T.ownerRow, "owner,admin"],
            [T.soleOwner, T.org, T.soleOwnerRow, "owner"],
            [T.covered, T.org, OrganizationUserId.create(), "admin,member"],
            [T.outsider, T.otherOrg, OrganizationUserId.create(), "member"],
        ] as const) {
            await db.user.create({ data: { id, name: `U-${id}`, email: `${id}@x.test` } });
            await db.organizationUser.create({
                data: { id: rowId, organizationId, userId: id, role },
            });
        }
    });

    describe("checkRoles", () => {
        it("reads an unchanged set, in any order, as no change", async () => {
            const check = await OrganizationMembers.checkRoles(ctx(), T.member, ["member"]);
            expect(check).toEqual({ membershipId: T.memberRow, stored: "member", changed: false });
        });

        it("reads a stored covered role sent back as its form defaults as no change", async () => {
            const check = await OrganizationMembers.checkRoles(ctx(), T.covered, ["admin"]);
            expect(check.changed).toBe(false);
        });

        it("reads a different set as a change", async () => {
            const check = await OrganizationMembers.checkRoles(ctx(), T.member, [
                "member",
                "skills-assessor",
            ]);
            expect(check.changed).toBe(true);
        });

        it("refuses an empty set for a non-owner", async () => {
            await expect(OrganizationMembers.checkRoles(ctx(), T.member, [])).rejects.toThrow(
                new ValidationError("Choose at least one role."),
            );
        });

        it("throws NotFoundError for a user outside the organisation", async () => {
            await expect(
                OrganizationMembers.checkRoles(ctx(), T.outsider, ["member"]),
            ).rejects.toThrow(new NotFoundError("That user is not a member of this organisation."));
        });
    });

    describe("setRoles", () => {
        it("replaces a member's roles, logs it and revalidates their cached roles", async () => {
            const result = await OrganizationMembers.setRoles(ctx(), T.member, [
                "member",
                "skills-assessor",
            ]);

            expect(result).toEqual({ id: T.memberRow, roles: ["member", "skills-assessor"] });
            expect(await storedRole(T.member)).toBe("member,skills-assessor");
            const entries = await db.logEntry.findMany({
                where: { objectType: "OrganizationMembership", objectId: T.memberRow },
            });
            expect(entries).toHaveLength(1);
            expect(entries[0].description).toBe(
                `Changed user ${T.member} role from member to member,skills-assessor`,
            );
            expect(vi.mocked(revalidateOrganizationUser)).toHaveBeenCalledWith(T.member);
        });

        it("keeps an owner's ownership", async () => {
            const result = await OrganizationMembers.setRoles(ctx(), T.owner, ["i3-editor"]);
            expect(result.roles).toEqual(["i3-editor"]);
            expect(await storedRole(T.owner)).toBe("owner,i3-editor");
        });

        it("lets an owner hold no other role", async () => {
            await OrganizationMembers.setRoles(ctx(), T.soleOwner, []);
            expect(await storedRole(T.soleOwner)).toBe("owner");
        });

        it("refuses an empty set for a non-owner, writing nothing", async () => {
            await expect(OrganizationMembers.setRoles(ctx(), T.covered, [])).rejects.toThrow(
                ValidationError,
            );
            expect(await storedRole(T.covered)).toBe("admin,member");
        });
    });
});
