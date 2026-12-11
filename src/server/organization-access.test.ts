/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/lib/permissions";
import { OrganizationId } from "@/lib/schemas/organization";
import { UserId } from "@/lib/schemas/user";

import { requireOrganization, requireOrganizationWith } from "./organization-access";

const mocks = vi.hoisted(() => ({
    forbidden: vi.fn(() => {
        // The real `forbidden()` signals by throwing a sentinel, so it never returns.
        throw new Error("NEXT_FORBIDDEN");
    }),
    notFound: vi.fn(() => {
        throw new Error("NEXT_NOT_FOUND");
    }),
    requireSession: vi.fn(),
    getOrganizationBySlug: vi.fn(),
    getOrganizationSettings: vi.fn(),
    getOrganizationUserRoles: vi.fn(),
    hasAnyRoleWithPermissions: vi.fn(),
}));

vi.mock("@/lib/permissions", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/permissions")>();
    return { ...actual, hasAnyRoleWithPermissions: mocks.hasAnyRoleWithPermissions };
});
vi.mock("next/navigation", () => ({ forbidden: mocks.forbidden, notFound: mocks.notFound }));
vi.mock("./session", () => ({ requireSession: mocks.requireSession }));
vi.mock("./cache/organization", () => ({ getOrganizationBySlug: mocks.getOrganizationBySlug }));
vi.mock("./cache/organization-settings", () => ({
    getOrganizationSettings: mocks.getOrganizationSettings,
}));
vi.mock("./cache/organization-user", () => ({
    getOrganizationUserRoles: mocks.getOrganizationUserRoles,
}));

const orgId = OrganizationId.create();
const userId = UserId.create();

function asRoles(roles: Role[]) {
    mocks.getOrganizationUserRoles.mockResolvedValue(roles);
}

beforeEach(async () => {
    vi.clearAllMocks();
    // `@/lib/permissions` is mocked above so the calls can be inspected; the real check still runs.
    const actual = await vi.importActual<typeof import("@/lib/permissions")>("@/lib/permissions");
    mocks.hasAnyRoleWithPermissions.mockImplementation(actual.hasAnyRoleWithPermissions);
    mocks.requireSession.mockResolvedValue({ user: { id: userId } });
    mocks.getOrganizationBySlug.mockResolvedValue({ id: orgId, slug: "acme" });
    mocks.getOrganizationSettings.mockResolvedValue({});
});

// The org scope's entry gate (#528). `requireOrganization` is `cache()`d, which outside a React
// render doesn't memoise, so each call runs afresh.
describe("requireOrganization", () => {
    it("lets in a role with organization view", async () => {
        asRoles(["skills-reporter"]);

        await expect(requireOrganization("acme")).resolves.toMatchObject({
            roles: ["skills-reporter"],
        });
        expect(mocks.notFound).not.toHaveBeenCalled();
    });

    it("responds not-found to a member whose roles are all team work", async () => {
        asRoles(["member", "skills-assessor", "i3-editor"]);

        await expect(requireOrganization("acme")).rejects.toThrow("NEXT_NOT_FOUND");
        expect(mocks.forbidden).not.toHaveBeenCalled();
    });
});

describe("requireOrganizationWith", () => {
    it("returns the access when a role grants every requested permission", async () => {
        asRoles(["admin"]);

        const access = await requireOrganizationWith("acme", { person: ["update"] });

        expect(access.roles).toEqual(["admin"]);
        expect(mocks.forbidden).not.toHaveBeenCalled();
    });

    it("calls forbidden() when no role grants the permission", async () => {
        asRoles(["skills-reporter"]);

        await expect(requireOrganizationWith("acme", { person: ["update"] })).rejects.toThrow(
            "NEXT_FORBIDDEN",
        );
        expect(mocks.forbidden).toHaveBeenCalledOnce();
    });

    it("denies when the permissions are only covered by a union of roles, not by any single one", async () => {
        // `i3-admin` holds i3Item:issue, `skills-reporter` holds skillCheck:view — neither holds both.
        asRoles(["i3-admin", "skills-reporter"]);

        await expect(
            requireOrganizationWith("acme", { i3Item: ["issue"], skillCheck: ["view"] }),
        ).rejects.toThrow("NEXT_FORBIDDEN");
    });

    it("grants when any one of several roles covers the request", async () => {
        asRoles(["skills-reporter", "admin"]);

        await expect(
            requireOrganizationWith("acme", { person: ["update"] }),
        ).resolves.toBeDefined();
    });

    // `requireOrganization` checks `organization:view` on its own; the requested permissions are
    // checked as asked, without it folded in.
    it("checks exactly the permissions asked for, without adding organization:view", async () => {
        asRoles(["admin"]);

        await requireOrganizationWith("acme", { person: ["update"] });

        expect(mocks.hasAnyRoleWithPermissions.mock.calls).toEqual([
            [["admin"], { organization: ["view"] }],
            [["admin"], { person: ["update"] }],
        ]);
    });

    it("denies an owner-only action to an admin", async () => {
        asRoles(["admin"]);

        await expect(requireOrganizationWith("acme", { organization: ["delete"] })).rejects.toThrow(
            "NEXT_FORBIDDEN",
        );
    });
});
