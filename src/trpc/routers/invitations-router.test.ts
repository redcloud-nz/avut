/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { nanoId16 } from "@/lib/id";
import { type Permissions } from "@/lib/permissions";
import { OrganizationId } from "@/lib/schemas/organization";
import { InvitationId } from "@/lib/schemas/organization-invitation";
import { OrganizationUserId } from "@/lib/schemas/organization-user";
import { PersonId } from "@/lib/schemas/person";
import { TeamId } from "@/lib/schemas/team";
import { TeamUserId } from "@/lib/schemas/team-user";
import { UserId } from "@/lib/schemas/user";
import { sendEmail } from "@/server/email";
import { isVerificationOtpEmailSuppressed } from "@/server/verification-otp-suppression";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { invitationsRouter } from "./invitations-router";

vi.mock("server-only", () => ({}));

// `signUp`/`createInvitation`/`cancelInvitation` delegate to Better Auth. The tests assert on
// that delegation — and on what surrounds it — rather than standing up a real auth instance.
const signUpEmailMock = vi.fn();
const signInEmailMock = vi.fn();
const createInvitationMock = vi.fn();
const cancelInvitationMock = vi.fn();
vi.mock("@/server/auth", () => ({
    auth: {
        api: {
            signUpEmail: (...args: unknown[]) => signUpEmailMock(...args),
            signInEmail: (...args: unknown[]) => signInEmailMock(...args),
            createInvitation: (...args: unknown[]) => createInvitationMock(...args),
            cancelInvitation: (...args: unknown[]) => cancelInvitationMock(...args),
        },
    },
}));

// The team-access email (`createTeamInvitation` for an existing member) goes through `sendEmail`;
// stub it, and the org settings its Reply-To comes from.
vi.mock("@/server/email", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/server/email")>()),
    sendEmail: vi.fn(async () => ({ ok: true as const })),
}));
vi.mock("@/server/cache/organization-settings", () => ({
    getOrganizationSettings: vi.fn(async () => ({ general: {} })),
}));

describe("invitations.getLanding", () => {
    // Dataset (all invited to the same organization by the same inviter):
    //   pending      → newcomer@example.com, no account, linked to a Person
    //   pendingKnown → existing@example.com, who has an account
    //   expired / accepted / rejected / canceled → one each, for existing@example.com
    const T = {
        org: OrganizationId.create(),
        inviter: UserId.create(),
        existing: UserId.create(),
        person: PersonId.create(),
        pending: InvitationId.create(),
        pendingKnown: InvitationId.create(),
        expired: InvitationId.create(),
        accepted: InvitationId.create(),
        rejected: InvitationId.create(),
        canceled: InvitationId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Mountain Rescue", slug: "mountain", createdAt: new Date() },
        });
        await db.user.create({
            data: {
                id: T.inviter,
                name: "Alex Admin",
                email: "admin@example.com",
                emailVerified: true,
            },
        });
        await db.user.create({
            data: {
                id: T.existing,
                name: "Existing",
                email: "existing@example.com",
                emailVerified: true,
            },
        });
        await db.person.create({
            data: {
                id: T.person,
                organizationId: T.org,
                name: "Nia Newcomer",
                email: "newcomer@example.com",
                status: "Active",
                tags: [],
                properties: {},
            },
        });

        const base = { organizationId: T.org, inviterId: T.inviter, role: "member" };
        const future = new Date("2099-01-01T00:00:00Z");
        const invite = (id: string, email: string, status: string, expiresAt = future) =>
            db.organizationInvitation.create({ data: { ...base, id, email, status, expiresAt } });

        await db.organizationInvitation.create({
            data: {
                ...base,
                id: T.pending,
                email: "newcomer@example.com",
                status: "pending",
                expiresAt: future,
                personId: T.person,
            },
        });
        await invite(T.pendingKnown, "existing@example.com", "pending");
        await invite(T.expired, "existing@example.com", "pending", new Date("2020-01-01"));
        await invite(T.accepted, "existing@example.com", "accepted");
        await invite(T.rejected, "existing@example.com", "rejected");
        await invite(T.canceled, "existing@example.com", "canceled");
        // Invited as `member`, given `skills-reporter` since.
        await db.organizationUser.create({
            data: {
                id: OrganizationUserId.create(),
                organizationId: T.org,
                userId: T.existing,
                role: "member,skills-reporter",
            },
        });
    });

    function anonymous() {
        return invitationsRouter.createCaller(
            // `createAuthenticatedMockContext` always carries a session; drop it for the
            // unauthenticated viewer.
            {
                ...createAuthenticatedMockContext({ user: { id: nanoId16() }, prisma: db }),
                auth: null,
            },
        );
    }

    function signedInAs(email: string) {
        return invitationsRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: nanoId16(), email }, prisma: db }),
        );
    }

    it("reports an unknown invitation as not-found rather than an error", async () => {
        const result = await anonymous().getLanding({ invitationId: InvitationId.create() });

        expect(result).toEqual({ state: "not-found" });
    });

    it("describes a pending invitation to an anonymous viewer without an account", async () => {
        const result = await anonymous().getLanding({ invitationId: T.pending });

        expect(result).toEqual({
            state: "pending",
            organization: { name: "Mountain Rescue", slug: "mountain" },
            inviterName: "Alex Admin",
            email: "newcomer@example.com",
            personName: "Nia Newcomer",
            hasAccount: false,
            viewer: { kind: "anonymous" },
        });
    });

    it("says an account exists when one does", async () => {
        const result = await anonymous().getLanding({ invitationId: T.pendingKnown });

        expect(result).toMatchObject({ state: "pending", hasAccount: true, personName: null });
    });

    it("recognises the recipient, ignoring case", async () => {
        const result = await signedInAs("Existing@Example.com").getLanding({
            invitationId: T.pendingKnown,
        });

        expect(result).toMatchObject({ viewer: { kind: "recipient" } });
    });

    // #528: whether "Open <org>" can be offered follows their roles now, not the invited role.
    it("tells the recipient whether their current roles let them open the org", async () => {
        const asExisting = invitationsRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.existing, email: "existing@example.com" },
                prisma: db,
            }),
        );

        await expect(asExisting.getLanding({ invitationId: T.accepted })).resolves.toMatchObject({
            viewer: { kind: "recipient", canOpenOrganization: true },
        });
        await expect(
            signedInAs("existing@example.com").getLanding({ invitationId: T.accepted }),
        ).resolves.toMatchObject({ viewer: { kind: "recipient", canOpenOrganization: false } });
    });

    it("identifies a viewer signed in as somebody else", async () => {
        const result = await signedInAs("someone@else.com").getLanding({
            invitationId: T.pendingKnown,
        });

        expect(result).toMatchObject({ viewer: { kind: "other", email: "someone@else.com" } });
    });

    it.each([
        ["expired", T.expired, "expired"],
        ["accepted", T.accepted, "accepted"],
        ["rejected", T.rejected, "rejected"],
        ["canceled", T.canceled, "canceled"],
    ] as const)("reports a %s invitation's state", async (_label, invitationId, state) => {
        const result = await anonymous().getLanding({ invitationId });

        expect(result).toMatchObject({ state });
    });
});

describe("invitations.createInvitation", () => {
    const T = {
        org: OrganizationId.create(),
        inviter: UserId.create(),
        person: PersonId.create(),
    };
    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: {
                id: T.org,
                name: "Mountain Rescue",
                slug: "mountain-create-invite",
                createdAt: new Date(),
            },
        });
        await db.user.create({
            data: {
                id: T.inviter,
                name: "Alex Admin",
                email: "admin-create-invite@example.com",
                emailVerified: true,
            },
        });
        await db.person.create({
            data: {
                id: T.person,
                organizationId: T.org,
                name: "Nia Newcomer",
                email: "newcomer-create-invite@example.com",
                status: "Active",
                tags: [],
                properties: {},
            },
        });
    });

    beforeEach(() => {
        createInvitationMock.mockReset();
    });

    function caller(permissions: Permissions = { invitation: ["create"], organization: ["view"] }) {
        return invitationsRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: T.inviter }, permissions, prisma: db }),
        );
    }

    it("sends the roles and organization to Better Auth, and logs the invitation", async () => {
        createInvitationMock.mockResolvedValue({
            id: InvitationId.create(),
            email: "invitee@example.com",
        });

        const { invitation } = await caller().createInvitation({
            organizationId: T.org,
            email: "Invitee@Example.com",
            roles: ["member", "i3-editor"],
        });

        expect(createInvitationMock).toHaveBeenCalledWith(
            expect.objectContaining({
                body: expect.objectContaining({
                    email: "invitee@example.com",
                    role: ["member", "i3-editor"],
                    organizationId: T.org,
                    resend: false,
                }),
            }),
        );
        expect(invitation.email).toBe("invitee@example.com");

        const entries = await db.logEntry.findMany({ where: { objectId: invitation.id } });
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({
            action: "Create",
            objectType: "OrganizationInvitation",
        });
    });

    it("passes personId through when inviting on behalf of a personnel record", async () => {
        createInvitationMock.mockResolvedValue({
            id: InvitationId.create(),
            email: "newcomer-create-invite@example.com",
        });

        await caller().createInvitation({
            organizationId: T.org,
            email: "newcomer-create-invite@example.com",
            roles: ["member"],
            personId: T.person,
        });

        expect(createInvitationMock).toHaveBeenCalledWith(
            expect.objectContaining({ body: expect.objectContaining({ personId: T.person }) }),
        );
    });

    it("refuses a caller without invitation:create", async () => {
        await expect(
            caller({ organization: ["view"] }).createInvitation({
                organizationId: T.org,
                email: "x@example.com",
                roles: ["member"],
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
        expect(createInvitationMock).not.toHaveBeenCalled();
    });
});

describe("invitations.cancelInvitation", () => {
    const T = {
        org: OrganizationId.create(),
        inviter: UserId.create(),
        invitation: InvitationId.create(),
    };
    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Org", slug: "cancel-invite-org", createdAt: new Date() },
        });
        await db.user.create({
            data: {
                id: T.inviter,
                name: "Admin",
                email: "admin-cancel-invite@example.com",
                emailVerified: true,
            },
        });
        await db.organizationInvitation.create({
            data: {
                id: T.invitation,
                organizationId: T.org,
                inviterId: T.inviter,
                email: "target@example.com",
                role: "member",
                status: "pending",
                expiresAt: new Date("2099-01-01"),
            },
        });
    });

    beforeEach(() => {
        cancelInvitationMock.mockReset();
    });

    it("cancels through Better Auth and logs a Revoke entry", async () => {
        cancelInvitationMock.mockResolvedValue({});

        const caller = invitationsRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.inviter },
                permissions: { invitation: ["cancel"], organization: ["view"] },
                prisma: db,
            }),
        );

        await caller.cancelInvitation({ organizationId: T.org, invitationId: T.invitation });

        expect(cancelInvitationMock).toHaveBeenCalledWith(
            expect.objectContaining({ body: { invitationId: T.invitation } }),
        );

        const entries = await db.logEntry.findMany({ where: { objectId: T.invitation } });
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({
            action: "Revoke",
            objectType: "OrganizationInvitation",
        });
    });
});

describe("invitations.listInvitations", () => {
    const T = {
        orgA: OrganizationId.create(),
        orgB: OrganizationId.create(),
        inviter: UserId.create(),
        pending: InvitationId.create(),
        canceled: InvitationId.create(),
        otherOrg: InvitationId.create(),
    };
    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.orgA, name: "Org A", slug: "org-a-list-invites", createdAt: new Date() },
        });
        await db.organization.create({
            data: { id: T.orgB, name: "Org B", slug: "org-b-list-invites", createdAt: new Date() },
        });
        await db.user.create({
            data: {
                id: T.inviter,
                name: "Admin",
                email: "admin-list-invites@example.com",
                emailVerified: true,
            },
        });

        const future = new Date("2099-01-01");
        await db.organizationInvitation.create({
            data: {
                id: T.pending,
                organizationId: T.orgA,
                inviterId: T.inviter,
                email: "pending@example.com",
                role: "member,i3-editor",
                status: "pending",
                expiresAt: future,
            },
        });
        await db.organizationInvitation.create({
            data: {
                id: T.canceled,
                organizationId: T.orgA,
                inviterId: T.inviter,
                email: "canceled@example.com",
                role: "member",
                status: "canceled",
                expiresAt: future,
            },
        });
        await db.organizationInvitation.create({
            data: {
                id: T.otherOrg,
                organizationId: T.orgB,
                inviterId: T.inviter,
                email: "other-org@example.com",
                role: "member",
                status: "pending",
                expiresAt: future,
            },
        });
    });

    function caller() {
        return invitationsRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.inviter },
                permissions: { invitation: ["view"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("lists every invitation for the organization, any status, roles as an array", async () => {
        const result = await caller().listInvitations({ organizationId: T.orgA });

        expect(result).toHaveLength(2);
        const byId = Object.fromEntries(result.map((r) => [r.id, r]));
        expect(byId[T.pending]).toMatchObject({
            status: "pending",
            roles: ["member", "i3-editor"],
        });
        expect(byId[T.canceled]).toMatchObject({ status: "canceled", roles: ["member"] });
    });

    it("never returns another organization's invitations", async () => {
        const result = await caller().listInvitations({ organizationId: T.orgA });
        expect(result.some((r) => r.id === T.otherOrg)).toBe(false);
    });
});

describe("invitations.signUp", () => {
    // Dataset:
    //   known    → pending, existing@example.com, who already has an account
    //   expired / accepted → not usable
    // Plus a `fresh` invitation created anew for every test (see `beforeEach`): signing up
    // consumes the address, so tests can't share one.
    const T = {
        org: OrganizationId.create(),
        inviter: UserId.create(),
        existing: UserId.create(),
        known: InvitationId.create(),
        expired: InvitationId.create(),
        accepted: InvitationId.create(),
    };

    const db = createMockPrisma();
    const password = "correct-horse-battery";

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Mountain Rescue", slug: "mountain", createdAt: new Date() },
        });
        for (const [id, email] of [
            [T.inviter, "admin@example.com"],
            [T.existing, "existing@example.com"],
        ] as const) {
            await db.user.create({ data: { id, name: email, email, emailVerified: true } });
        }

        await invite(T.known, "existing@example.com", "pending");
        await invite(T.expired, "late@example.com", "pending", new Date("2020-01-01"));
        await invite(T.accepted, "done@example.com", "accepted");
    });

    function invite(
        id: string,
        email: string,
        status: string,
        expiresAt = new Date("2099-01-01T00:00:00Z"),
    ) {
        return db.organizationInvitation.create({
            data: {
                id,
                email,
                status,
                expiresAt,
                organizationId: T.org,
                inviterId: T.inviter,
                role: "member",
            },
        });
    }

    let fresh: InvitationId;
    let freshEmail: string;
    let suppressedDuringSignUp: boolean | undefined;

    beforeEach(async () => {
        // Mixed case on purpose: the account must be created for the lowercased address.
        const local = nanoId16().toLowerCase();
        fresh = InvitationId.create();
        freshEmail = `${local}@example.com`;
        await invite(fresh, `${local}@Example.COM`, "pending");

        suppressedDuringSignUp = undefined;
        signUpEmailMock.mockReset();
        signInEmailMock.mockReset();
        signUpEmailMock.mockImplementation(
            async ({ body }: { body: { name: string; email: string } }) => {
                suppressedDuringSignUp = isVerificationOtpEmailSuppressed();
                const user = await db.user.create({
                    data: {
                        id: UserId.create(),
                        name: body.name,
                        email: body.email,
                        emailVerified: false,
                    },
                });
                return { token: null, user };
            },
        );
    });

    function caller(signedIn = false) {
        const ctx = createAuthenticatedMockContext({ user: { id: nanoId16() }, prisma: db });
        return invitationsRouter.createCaller(signedIn ? ctx : { ...ctx, auth: null });
    }

    it("creates a verified account for the invited address and signs it in", async () => {
        const { userId } = await caller().signUp({
            invitationId: fresh,
            name: "Nia Newcomer",
            password,
        });

        const user = await db.user.findUnique({ where: { id: userId } });
        expect(user).toMatchObject({
            email: freshEmail,
            name: "Nia Newcomer",
            emailVerified: true,
        });
        expect(signInEmailMock).toHaveBeenCalledWith(
            expect.objectContaining({ body: { email: freshEmail, password } }),
        );
    });

    it("sends the verification code email nowhere — the sign-up runs with it suppressed", async () => {
        await caller().signUp({ invitationId: fresh, name: "Nia Newcomer", password });

        expect(suppressedDuringSignUp).toBe(true);
        // And only there: it doesn't leak past the call.
        expect(isVerificationOtpEmailSuppressed()).toBe(false);
    });

    it("takes the email from the invitation, never from the caller", async () => {
        await caller().signUp({ invitationId: fresh, name: "Nia Newcomer", password });

        expect(signUpEmailMock).toHaveBeenCalledWith(
            expect.objectContaining({
                body: { name: "Nia Newcomer", email: freshEmail, password },
            }),
        );
    });

    it("records who created the account, and from which invitation, on the new user's own log", async () => {
        const { userId } = await caller().signUp({
            invitationId: fresh,
            name: "Nia Newcomer",
            password,
        });

        const entries = await db.logEntry.findMany({ where: { objectId: userId } });
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({
            scope: "user",
            ownerId: userId,
            userId,
            action: "Create",
            objectType: "User",
        });
        expect(entries[0].description).toContain("Mountain Rescue");
    });

    it("refuses when an account already exists for the address", async () => {
        await expect(
            caller().signUp({ invitationId: T.known, name: "Impostor", password }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        expect(signUpEmailMock).not.toHaveBeenCalled();
    });

    it("reports a conflict when Better Auth answers with a user that was never written", async () => {
        // A concurrent sign-up for the same address gets Better Auth's generic duplicate response:
        // a synthetic user with an id that isn't in the database.
        signUpEmailMock.mockImplementation(async () => ({
            token: null,
            user: { id: UserId.create(), name: "Nia Newcomer", email: freshEmail },
        }));

        await expect(
            caller().signUp({ invitationId: fresh, name: "Nia Newcomer", password }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
        expect(signInEmailMock).not.toHaveBeenCalled();
    });

    it.each([
        ["expired", T.expired],
        ["already accepted", T.accepted],
        ["unknown", InvitationId.create()],
    ])("refuses an invitation that is %s", async (_label, invitationId) => {
        await expect(
            caller().signUp({ invitationId, name: "Nia Newcomer", password }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
        expect(signUpEmailMock).not.toHaveBeenCalled();
    });

    it("refuses a caller who is already signed in", async () => {
        await expect(
            caller(true).signUp({ invitationId: fresh, name: "Nia Newcomer", password }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        expect(signUpEmailMock).not.toHaveBeenCalled();
    });

    it("rejects a password that fails the policy before touching Better Auth", async () => {
        await expect(
            caller().signUp({ invitationId: fresh, name: "Nia Newcomer", password: "short" }),
        ).rejects.toThrow();
        expect(signUpEmailMock).not.toHaveBeenCalled();
    });
});

describe("invitations team invitations", () => {
    // Dataset (one organization, Rescue is Active, Alpine is Archived):
    //   admin   → the inviter, a member of the org
    //   member  → member@…, a member of the org with no access to Rescue
    //   granted → granted@…, a member who already has access to Rescue
    //   closed  → closed@…, a member whose account is Deleted
    //   pending invitations: teamPending (Rescue, teamwide@…), orgPending (no team, orgwide@…),
    //   expired (Rescue, expired@…), otherTeam (Alpine, alpine@…)
    const T = {
        org: OrganizationId.create(),
        team: TeamId.create(),
        archivedTeam: TeamId.create(),
        admin: UserId.create(),
        member: UserId.create(),
        granted: UserId.create(),
        closed: UserId.create(),
        teamPending: InvitationId.create(),
        orgPending: InvitationId.create(),
        expired: InvitationId.create(),
        otherTeam: InvitationId.create(),
    };
    const db = createMockPrisma();
    const DAY = 24 * 60 * 60 * 1000;

    beforeAll(async () => {
        await db.organization.create({
            data: {
                id: T.org,
                name: "Mountain Rescue",
                slug: "mountain-team-invite",
                createdAt: new Date(),
            },
        });
        for (const [id, name, status] of [
            [T.admin, "Alex Admin", "Active"],
            [T.member, "Mia Member", "Active"],
            [T.granted, "Gus Granted", "Active"],
            [T.closed, "Cleo Closed", "Deleted"],
        ] as const) {
            await db.user.create({
                data: {
                    id,
                    name,
                    email: `${name.split(" ")[1].toLowerCase()}@example.com`,
                    emailVerified: true,
                    status,
                },
            });
            await db.organizationUser.create({
                data: {
                    id: OrganizationUserId.create(),
                    organizationId: T.org,
                    userId: id,
                    role: "member",
                },
            });
        }
        for (const [id, name, status] of [
            [T.team, "Rescue", "Active"],
            [T.archivedTeam, "Alpine", "Archived"],
        ] as const) {
            await db.team.create({
                data: {
                    id,
                    organizationId: T.org,
                    name,
                    slug: name.toLowerCase(),
                    status,
                    tags: [],
                    properties: {},
                },
            });
        }
        await db.teamUser.create({
            data: {
                id: TeamUserId.create(),
                organizationId: T.org,
                teamId: T.team,
                userId: T.granted,
            },
        });
        for (const [id, email, teamId, expiresAt, role] of [
            [T.teamPending, "teamwide@example.com", T.team, new Date(Date.now() + DAY), "member"],
            [T.orgPending, "orgwide@example.com", null, new Date(Date.now() + DAY), "member"],
            [
                T.expired,
                "expired@example.com",
                T.team,
                new Date(Date.now() - DAY),
                "member,skills-assessor",
            ],
            [
                T.otherTeam,
                "alpine@example.com",
                T.archivedTeam,
                new Date(Date.now() + DAY),
                "member",
            ],
        ] as const) {
            await db.organizationInvitation.create({
                data: {
                    id,
                    organizationId: T.org,
                    email,
                    role,
                    teamId,
                    status: "pending",
                    expiresAt,
                    inviterId: T.admin,
                },
            });
        }
    });

    beforeEach(() => {
        createInvitationMock.mockReset();
        cancelInvitationMock.mockReset();
        vi.mocked(sendEmail).mockClear();
    });

    function caller(permissions: Permissions = { member: ["update"], organization: ["view"] }) {
        return invitationsRouter.createCaller(
            createAuthenticatedMockContext({ user: { id: T.admin }, permissions, prisma: db }),
        );
    }

    describe("createTeamInvitation", () => {
        it("invites a newcomer with the chosen roles, naming the team, and logs it against the team", async () => {
            const id = InvitationId.create();
            createInvitationMock.mockResolvedValue({ id, email: "newcomer@example.com" });

            const result = await caller().createTeamInvitation({
                organizationId: T.org,
                teamId: T.team,
                email: "Newcomer@Example.com",
                roles: ["member", "skills-assessor"],
            });

            expect(result).toEqual({ kind: "invited", email: "newcomer@example.com" });
            expect(createInvitationMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    body: {
                        email: "newcomer@example.com",
                        role: ["member", "skills-assessor"],
                        organizationId: T.org,
                        teamId: T.team,
                        resend: false,
                    },
                }),
            );
            const [entry] = await db.logEntry.findMany({ where: { objectId: id } });
            expect(entry).toMatchObject({
                action: "Create",
                objectType: "OrganizationInvitation",
                description:
                    "Invited newcomer@example.com to join the team as member,skills-assessor",
            });
            const refs = await db.logEntryObject.findMany({
                where: { logEntryId: entry.id, role: "context" },
            });
            expect(refs.map((ref) => ref.objectId)).toEqual([T.team]);
        });

        it("grants an existing member access directly and emails them, leaving their roles", async () => {
            const result = await caller().createTeamInvitation({
                organizationId: T.org,
                teamId: T.team,
                email: "member@example.com",
                roles: ["skills-admin"],
            });

            expect(result).toEqual({ kind: "granted", emailSent: true });
            expect(createInvitationMock).not.toHaveBeenCalled();
            expect(
                await db.teamUser.findUnique({
                    where: { teamId_userId: { teamId: T.team, userId: T.member } },
                }),
            ).not.toBeNull();
            expect(
                await db.organizationUser.findFirst({
                    where: { organizationId: T.org, userId: T.member },
                }),
            ).toMatchObject({ role: "member" });
            expect(sendEmail).toHaveBeenCalledWith(
                expect.objectContaining({
                    to: "member@example.com",
                    subject: "You now have access to Rescue on AVUT",
                }),
            );
        });

        it("refuses a member who already has access", async () => {
            await expect(
                caller().createTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    email: "granted@example.com",
                    roles: ["member"],
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
            expect(sendEmail).not.toHaveBeenCalled();
        });

        it("refuses a member whose account is closed", async () => {
            await expect(
                caller().createTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    email: "closed@example.com",
                    roles: ["member"],
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it.each([
            ["this team", "teamwide@example.com", /Resend it from the list/],
            ["the organization", "orgwide@example.com", /organisation admin/],
        ])("refuses an address with a pending invitation to %s", async (_, email, message) => {
            await expect(
                caller().createTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    email,
                    roles: ["member"],
                }),
            ).rejects.toMatchObject({ code: "CONFLICT", message: expect.stringMatching(message) });
            expect(createInvitationMock).not.toHaveBeenCalled();
        });

        it("invites again over an expired invitation", async () => {
            createInvitationMock.mockResolvedValue({ id: InvitationId.create() });

            await expect(
                caller().createTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    email: "expired@example.com",
                    roles: ["member"],
                }),
            ).resolves.toMatchObject({ kind: "invited" });
        });

        it("refuses for a team that isn't Active", async () => {
            await expect(
                caller().createTeamInvitation({
                    organizationId: T.org,
                    teamId: T.archivedTeam,
                    email: "someone@example.com",
                    roles: ["member"],
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });
        });

        it("refuses a caller without member:update", async () => {
            await expect(
                caller({ member: ["view"], organization: ["view"] }).createTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    email: "someone@example.com",
                    roles: ["member"],
                }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
        });
    });

    describe("listTeamInvitations", () => {
        it("lists the team's pending invitations, expired ones included", async () => {
            const invitations = await caller().listTeamInvitations({
                organizationId: T.org,
                teamId: T.team,
            });

            expect(invitations.map((invitation) => invitation.id).sort()).toEqual(
                [T.teamPending, T.expired].sort(),
            );
        });

        it("refuses a caller without member:update", async () => {
            await expect(
                caller({ member: ["view"], organization: ["view"] }).listTeamInvitations({
                    organizationId: T.org,
                    teamId: T.team,
                }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
        });
    });

    describe("resendTeamInvitation", () => {
        it("resends an unexpired invitation in place", async () => {
            createInvitationMock.mockResolvedValue({ id: T.teamPending });

            await caller().resendTeamInvitation({
                organizationId: T.org,
                teamId: T.team,
                invitationId: T.teamPending,
            });

            expect(cancelInvitationMock).not.toHaveBeenCalled();
            expect(createInvitationMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    body: expect.objectContaining({
                        email: "teamwide@example.com",
                        role: ["member"],
                        teamId: T.team,
                        resend: true,
                    }),
                }),
            );
        });

        it("replaces an expired invitation with a new one, keeping its roles", async () => {
            const replacement = InvitationId.create();
            createInvitationMock.mockResolvedValue({ id: replacement });

            await caller().resendTeamInvitation({
                organizationId: T.org,
                teamId: T.team,
                invitationId: T.expired,
            });

            expect(createInvitationMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    body: expect.objectContaining({
                        role: ["member", "skills-assessor"],
                        resend: false,
                    }),
                }),
            );
            expect(cancelInvitationMock).toHaveBeenCalledWith(
                expect.objectContaining({ body: { invitationId: T.expired } }),
            );
            // Sent first, so a refused send never leaves the old invitation cancelled.
            expect(createInvitationMock.mock.invocationCallOrder[0]).toBeLessThan(
                cancelInvitationMock.mock.invocationCallOrder[0],
            );
            const revoked = await db.logEntry.findMany({
                where: { objectId: T.expired, action: "Revoke" },
            });
            expect(revoked).toHaveLength(1);
            const [created] = await db.logEntry.findMany({
                where: { objectId: replacement, action: "Create" },
            });
            expect(created.description).toBe(
                `Invited expired@example.com to join the team again, as member,skills-assessor, replacing expired invitation ${T.expired}`,
            );
        });

        it("keeps an expired invitation when the send is refused", async () => {
            createInvitationMock.mockRejectedValue(new Error("refused"));

            await expect(
                caller().resendTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    invitationId: T.expired,
                }),
            ).rejects.toThrow();
            expect(cancelInvitationMock).not.toHaveBeenCalled();
        });

        it("refuses an invitation for another team", async () => {
            await expect(
                caller().resendTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    invitationId: T.otherTeam,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            expect(createInvitationMock).not.toHaveBeenCalled();
        });
    });

    describe("cancelTeamInvitation", () => {
        it("cancels the team's invitation and logs it", async () => {
            await caller().cancelTeamInvitation({
                organizationId: T.org,
                teamId: T.team,
                invitationId: T.teamPending,
            });

            expect(cancelInvitationMock).toHaveBeenCalledWith(
                expect.objectContaining({ body: { invitationId: T.teamPending } }),
            );
            const entries = await db.logEntry.findMany({
                where: { objectId: T.teamPending, action: "Revoke" },
            });
            expect(entries).toHaveLength(1);
        });

        it("refuses an organization-wide invitation", async () => {
            await expect(
                caller().cancelTeamInvitation({
                    organizationId: T.org,
                    teamId: T.team,
                    invitationId: T.orgPending,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
            expect(cancelInvitationMock).not.toHaveBeenCalled();
        });
    });
});
