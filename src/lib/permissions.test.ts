/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import {
    grantableRoleSchema,
    hasAnyRoleWithPermissions,
    hasOwnerRole,
    Permissions,
    roleCovers,
    Roles,
    roles,
} from "./permissions";

function can(role: keyof typeof Roles, permissions: Permissions): boolean {
    return Roles[role].authorize(permissions).success;
}

describe("Roles", () => {
    // `organization: ["view"]` lets a role into the org scope (#528). The roles whose work is
    // all in team scope don't have it.
    it("lets only the roles with org-level work into the org scope", () => {
        expect(roles.filter((role) => can(role, { organization: ["view"] }))).toEqual([
            "owner",
            "admin",
            "i3-admin",
            "skills-admin",
            "skills-author",
            "skills-reporter",
        ]);
    });

    // A member may hold only a module role (e.g. `i3-editor`), so every role — not just the
    // org-wide ones — has to be able to read and write its own notes.
    it.each(roles)("%s can view and create organization notes", (role) => {
        expect(can(role, { organizationNote: ["view", "create"] })).toBe(true);
    });

    it("lets only owner and admin update or delete any organization note", () => {
        expect(roles.filter((role) => can(role, { organizationNote: ["update"] }))).toEqual([
            "owner",
            "admin",
        ]);
        expect(roles.filter((role) => can(role, { organizationNote: ["delete"] }))).toEqual([
            "owner",
            "admin",
        ]);
    });

    it("lets only owner, admin and the I3 roles update D4H equipment or work D4H tasks", () => {
        const d4hEditors = ["owner", "admin", "i3-editor", "i3-admin"];
        expect(roles.filter((role) => can(role, { d4hEquipment: ["update"] }))).toEqual(d4hEditors);
        expect(roles.filter((role) => can(role, { d4hTask: ["view", "apply"] }))).toEqual(
            d4hEditors,
        );
        expect(can("member", { d4hEquipment: ["view"] })).toBe(true);
    });

    it("gives D4H attendance reminders only to owner and admin", () => {
        expect(roles.filter((role) => can(role, { d4hNag: ["view"] }))).toEqual(["owner", "admin"]);
        expect(can("admin", { d4hNag: ["view", "update", "run"] })).toBe(true);
        expect(can("owner", { d4hNag: ["view", "update", "run"] })).toBe(true);
        expect(can("member", { d4hNag: ["view"] })).toBe(false);
    });

    it("gives I3 audits only to the I3 roles", () => {
        expect(
            roles.filter((role) =>
                can(role, { i3Audit: ["view", "create", "update", "delete", "send"] }),
            ),
        ).toEqual(["i3-editor", "i3-admin"]);
        // An owner or admin who works in I3 also holds an I3 role.
        expect(can("owner", { i3Audit: ["view"] })).toBe(false);
        expect(can("admin", { i3Audit: ["view"] })).toBe(false);
        expect(can("member", { i3Audit: ["view"] })).toBe(false);
    });

    // So team names on the I3 pages can link to the team page (#528, #630).
    it.each(["i3-editor", "i3-admin"] as const)("%s can view teams", (role) => {
        expect(can(role, { team: ["view"] })).toBe(true);
    });

    describe("i3-editor", () => {
        // getLinkedPerson / listPersonLinks / getLinkedUser all require both halves.
        it("can read the user↔person link", () => {
            expect(can("i3-editor", { member: ["view"], person: ["view"] })).toBe(true);
        });

        it("can work items but not author templates", () => {
            expect(can("i3-editor", { i3Item: ["issue"] })).toBe(true);
            expect(can("i3-editor", { i3Template: ["view"] })).toBe(true);
            expect(can("i3-editor", { i3Template: ["create"] })).toBe(false);
        });

        it("can view bundles but not change them", () => {
            expect(can("i3-editor", { i3Bundle: ["view"] })).toBe(true);
            expect(can("i3-editor", { i3Bundle: ["create"] })).toBe(false);
            expect(can("i3-editor", { i3Bundle: ["update"] })).toBe(false);
            expect(can("i3-editor", { i3Bundle: ["delete"] })).toBe(false);
        });
    });

    describe("i3-admin", () => {
        it("can author and delete templates, including through trash", () => {
            expect(can("i3-admin", { i3Template: ["view", "create", "update", "delete"] })).toBe(
                true,
            );
        });

        it("can manage bundles", () => {
            expect(can("i3-admin", { i3Bundle: ["view", "create", "update", "delete"] })).toBe(
                true,
            );
        });

        it("covers i3-editor", () => {
            expect(roleCovers("i3-admin", "i3-editor")).toBe(true);
        });
    });

    describe("skills-assessor", () => {
        it("can record skill checks, but never update or delete one through the permission system", () => {
            expect(can("skills-assessor", { skillCheck: ["create"] })).toBe(true);
            // `skillCheck` has no `"update"` action at all any more — editing an existing check
            // is a row-ownership check in the router (`assessorId === current user`), not a
            // permission gate.
            expect(can("skills-assessor", { skillCheck: ["delete"] })).toBe(false);
        });

        it("can read personnel and teams to pick assessee and assessor", () => {
            expect(can("skills-assessor", { person: ["view"] })).toBe(true);
            expect(can("skills-assessor", { team: ["view"] })).toBe(true);
        });

        it("can create and update sessions, but not delete or approve them", () => {
            expect(can("skills-assessor", { skillCheckSession: ["create"] })).toBe(true);
            expect(can("skills-assessor", { skillCheckSession: ["update"] })).toBe(true);
            expect(can("skills-assessor", { skillCheckSession: ["delete"] })).toBe(false);
            expect(can("skills-assessor", { skillCheckSession: ["approve"] })).toBe(false);
        });

        it("cannot subscribe to skill packages", () => {
            expect(can("skills-assessor", { skillPackageSubscription: ["view"] })).toBe(true);
            expect(can("skills-assessor", { skillPackageSubscription: ["subscribe"] })).toBe(false);
        });
    });

    describe("skills-admin", () => {
        it("approves and cleans up sessions and deletes erroneous checks", () => {
            expect(can("skills-admin", { skillCheckSession: ["approve"] })).toBe(true);
            expect(can("skills-admin", { skillCheckSession: ["delete"] })).toBe(true);
            expect(can("skills-admin", { skillCheck: ["delete"] })).toBe(true);
        });

        // The session pages list personnel and teams (`listPersonnel`, `teams.listTeams`) to
        // pick assessors and assessees — without these the role can't open them.
        it("can read personnel and teams to manage session personnel", () => {
            expect(can("skills-admin", { person: ["view"] })).toBe(true);
            expect(can("skills-admin", { team: ["view"] })).toBe(true);
        });

        it("is the only role that can subscribe to skill packages", () => {
            expect(can("skills-admin", { skillPackageSubscription: ["subscribe"] })).toBe(true);
            for (const role of roles.filter((r) => r !== "skills-admin")) {
                expect(can(role, { skillPackageSubscription: ["subscribe"] })).toBe(false);
            }
        });

        it("covers skills-assessor and skills-reporter", () => {
            expect(roleCovers("skills-admin", "skills-assessor")).toBe(true);
            expect(roleCovers("skills-admin", "skills-reporter")).toBe(true);
        });
    });

    describe("skills-author", () => {
        it("can author packages", () => {
            expect(can("skills-author", { skillPackage: ["publish"] })).toBe(true);
        });

        it("cannot administer the organization", () => {
            expect(can("skills-author", { organization: ["update"] })).toBe(false);
            expect(can("skills-author", { person: ["create"] })).toBe(false);
        });
    });

    describe("skills-reporter", () => {
        it("is read-only across the skills surface", () => {
            expect(can("skills-reporter", { skillCheck: ["view"] })).toBe(true);
            expect(can("skills-reporter", { skillCheckSession: ["view"] })).toBe(true);
            expect(can("skills-reporter", { skillPackageSubscription: ["view"] })).toBe(true);
            expect(can("skills-reporter", { person: ["view"] })).toBe(true);
            expect(can("skills-reporter", { team: ["view"] })).toBe(true);
        });

        it("cannot create, update, delete, or approve anything", () => {
            expect(can("skills-reporter", { skillCheck: ["create"] })).toBe(false);
            expect(can("skills-reporter", { skillCheckSession: ["create"] })).toBe(false);
            expect(can("skills-reporter", { skillCheckSession: ["approve"] })).toBe(false);
            expect(can("skills-reporter", { skillPackageSubscription: ["subscribe"] })).toBe(false);
        });
    });

    describe("member", () => {
        // Deliberately read-only: the omissions below are intentional, not gaps.
        it("is read-only", () => {
            expect(can("member", { person: ["view"] })).toBe(true);
            expect(can("member", { team: ["view"] })).toBe(true);
            expect(can("member", { person: ["create"] })).toBe(false);
            expect(can("member", { team: ["update"] })).toBe(false);
            expect(can("member", { skillCheck: ["view"] })).toBe(false);
        });

        it("no longer holds member:view", () => {
            expect(can("member", { member: ["view"] })).toBe(false);
        });

        it("keeps the baseline skillPackageSubscription:view", () => {
            expect(can("member", { skillPackageSubscription: ["view"] })).toBe(true);
            expect(can("member", { skillPackageSubscription: ["subscribe"] })).toBe(false);
        });
    });

    describe("owner and admin", () => {
        it("hold admin CRUD, except that only the owner may delete the org or grant ownership", () => {
            expect(can("owner", { organization: ["delete"] })).toBe(true);
            expect(can("admin", { organization: ["delete"] })).toBe(false);
            expect(can("admin", { organization: ["update"] })).toBe(true);

            expect(can("owner", { member: ["owner"] })).toBe(true);
            expect(can("admin", { member: ["owner"] })).toBe(false);

            for (const role of ["owner", "admin"] as const) {
                expect(can(role, { member: ["create", "update", "delete"] })).toBe(true);
                expect(can(role, { invitation: ["create", "update", "cancel"] })).toBe(true);
                expect(can(role, { person: ["create", "delete"] })).toBe(true);
                expect(can(role, { team: ["create", "delete"] })).toBe(true);
                expect(can(role, { skillPackageSubscription: ["view"] })).toBe(true);
            }
        });

        it("get no I3 or Skill Track access beyond what member already has", () => {
            for (const role of ["owner", "admin"] as const) {
                expect(can(role, { i3Item: ["view"] })).toBe(false);
                expect(can(role, { i3Template: ["view"] })).toBe(false);
                expect(can(role, { i3Bundle: ["view"] })).toBe(false);
                expect(can(role, { skillCheck: ["view"] })).toBe(false);
                expect(can(role, { skillCheckSession: ["view"] })).toBe(false);
                expect(can(role, { skillPackage: ["view"] })).toBe(false);
                expect(can(role, { skillPackageSubscription: ["subscribe"] })).toBe(false);
            }
        });
    });
});

describe("hasAnyRoleWithPermissions", () => {
    // Pins equivalence with Better Auth's own `hasPermissionFn` (organization plugin): granted
    // if a single role in the list authorizes the full permission set. Only holds because AVUT's
    // org plugin config sets no `creatorRole`/`allowCreatorAllPermissions` override — if either
    // is ever configured, this equivalence (and the local-evaluation optimisation it justifies
    // in `createTrpcContext`) needs revisiting.
    it("grants when any single role authorizes every requested permission", () => {
        expect(hasAnyRoleWithPermissions(["member"], { person: ["view"] })).toBe(true);
        expect(hasAnyRoleWithPermissions(["member", "owner"], { organization: ["delete"] })).toBe(
            true,
        );
    });

    // `organizationProcedure()` asks for nothing beyond membership (#523). Better Auth's
    // `authorize` refuses an empty request, so this must not hand it one.
    it("grants a request for nothing", () => {
        expect(hasAnyRoleWithPermissions(["member"], {})).toBe(true);
        expect(hasAnyRoleWithPermissions(["skills-assessor"], { person: [] })).toBe(true);
    });

    it("ignores empty action lists alongside real ones", () => {
        expect(hasAnyRoleWithPermissions(["member"], { person: ["view"], team: [] })).toBe(true);
        expect(hasAnyRoleWithPermissions(["member"], { person: ["delete"], team: [] })).toBe(false);
    });

    it("denies when no single role covers the full request", () => {
        expect(hasAnyRoleWithPermissions(["member"], { person: ["delete"] })).toBe(false);
        expect(hasAnyRoleWithPermissions([], { person: ["view"] })).toBe(false);
    });

    it("does not grant by summing partial permissions across roles", () => {
        // "i3-editor" has i3Item but not skillCheck, "skills-assessor" has skillCheck but not
        // i3Item — neither role alone satisfies a request for both.
        expect(
            hasAnyRoleWithPermissions(["i3-editor", "skills-assessor"], {
                i3Item: ["issue"],
                skillCheck: ["create"],
            }),
        ).toBe(false);
    });

    it("lets admin and member be held simultaneously — the primary/secondary split is gone", () => {
        expect(hasAnyRoleWithPermissions(["admin", "member"], { member: ["create"] })).toBe(true);
        expect(
            hasAnyRoleWithPermissions(["admin", "member"], { skillPackageSubscription: ["view"] }),
        ).toBe(true);
    });
});

describe("hasOwnerRole", () => {
    it("matches owner as a whole stored entry, alongside other roles", () => {
        expect(hasOwnerRole("owner")).toBe(true);
        expect(hasOwnerRole("member,owner")).toBe(true);
        expect(hasOwnerRole("admin,member")).toBe(false);
        expect(hasOwnerRole("")).toBe(false);
    });
});

describe("roleCovers", () => {
    it("holds for owner over admin, but not the reverse", () => {
        expect(roleCovers("owner", "admin")).toBe(true);
        expect(roleCovers("admin", "owner")).toBe(false);
    });

    it("holds for admin over member, but not the reverse", () => {
        expect(roleCovers("admin", "member")).toBe(true);
        expect(roleCovers("member", "admin")).toBe(false);
    });

    it("does not reach across modules", () => {
        expect(roleCovers("skills-admin", "skills-author")).toBe(false);
        expect(roleCovers("i3-admin", "skills-reporter")).toBe(false);
    });
});

describe("roleGrant", () => {
    // The delegation rule: a role may hand out only a role it covers, so granting can never give
    // away more than the granter holds. Full role editors (`member: ["update"]`) are exempt —
    // they already assign any role through `setOrganizationMemberRole`.
    it.each(roles)(
        "%s grants only roles it covers, unless it can edit any member's roles",
        (role) => {
            if (can(role, { member: ["update"] })) return;
            for (const granted of grantableRoleSchema.options) {
                if (can(role, { roleGrant: [granted] }))
                    expect(roleCovers(role, granted)).toBe(true);
            }
        },
    );

    it("lets skills-admin, admin and owner grant skills-assessor, and no one else", () => {
        expect(roles.filter((role) => can(role, { roleGrant: ["skills-assessor"] }))).toEqual([
            "owner",
            "admin",
            "skills-admin",
        ]);
    });
});
