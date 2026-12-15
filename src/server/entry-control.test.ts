/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { OrganizationId } from "@/lib/schemas/organization";
import { InvitationId } from "@/lib/schemas/organization-invitation";
import { OrganizationUserId } from "@/lib/schemas/organization-user";
import { TeamId } from "@/lib/schemas/team";
import { TeamUserId } from "@/lib/schemas/team-user";
import { UserId } from "@/lib/schemas/user";
import { createMockPrisma } from "@/test/create-prisma-mock";

import { getEntryControl } from "./entry-control";

const mocks = vi.hoisted(() => ({
    db: null as unknown as ReturnType<typeof createMockPrisma>,
    requireSession: vi.fn(),
}));

// The in-memory client stands in for the real one, which this module imports directly.
vi.mock("@/server/prisma", async () => {
    const { createMockPrisma } = await import("@/test/create-prisma-mock");
    mocks.db = createMockPrisma();
    return { default: mocks.db };
});
vi.mock("@/server/session", () => ({ requireSession: mocks.requireSession }));

describe("getEntryControl", () => {
    const T = {
        open: OrganizationId.create(), // the caller can open it (skills-reporter)
        closed: OrganizationId.create(), // the caller can't (member)
        openTeam: TeamId.create(),
        closedTeamA: TeamId.create(),
        closedTeamB: TeamId.create(),
        archivedTeam: TeamId.create(),
    };

    let nextEmail = 0;

    /** A fresh user, member of the given orgs with the given roles, granted the given teams. */
    async function caller(memberships: [OrganizationId, string][], teams: TeamId[] = []) {
        const db = mocks.db;
        const id = UserId.create();
        const email = `caller${nextEmail++}@example.com`;
        await db.user.create({ data: { id, name: email, email, emailVerified: true } });
        for (const [organizationId, role] of memberships) {
            await db.organizationUser.create({
                data: { id: OrganizationUserId.create(), organizationId, userId: id, role },
            });
        }
        for (const teamId of teams) {
            const team = await db.team.findUniqueOrThrow({ where: { id: teamId } });
            await db.teamUser.create({
                data: {
                    id: TeamUserId.create(),
                    organizationId: team.organizationId,
                    teamId,
                    userId: id,
                },
            });
        }
        mocks.requireSession.mockResolvedValue({ user: { id, email } });
        return { id, email };
    }

    beforeAll(async () => {
        const db = mocks.db;
        for (const [id, slug] of [
            [T.open, "open"],
            [T.closed, "closed"],
        ] as const) {
            await db.organization.create({
                data: { id, name: slug, slug, createdAt: new Date() },
            });
        }
        for (const [id, organizationId, slug, status] of [
            [T.openTeam, T.open, "open-team", "Active"],
            [T.closedTeamA, T.closed, "team-a", "Active"],
            [T.closedTeamB, T.closed, "team-b", "Active"],
            [T.archivedTeam, T.closed, "archived", "Archived"],
        ] as const) {
            await db.team.create({
                data: { id, organizationId, name: slug, slug, status, tags: [], properties: {} },
            });
        }
    });

    beforeEach(() => mocks.requireSession.mockReset());

    it("proceeds to the one org the caller can open", async () => {
        await caller([[T.open, "member,skills-reporter"]]);

        expect(await getEntryControl()).toEqual({ status: "Proceed", href: "/orgs/open" });
    });

    it("proceeds to the org, not its team, when the caller can open the org", async () => {
        await caller([[T.open, "skills-reporter"]], [T.openTeam]);

        expect(await getEntryControl()).toEqual({ status: "Proceed", href: "/orgs/open" });
    });

    it("proceeds to the one team of a team-only member", async () => {
        await caller([[T.closed, "member,skills-assessor"]], [T.closedTeamA, T.archivedTeam]);

        expect(await getEntryControl()).toEqual({ status: "Proceed", href: "/teams/team-a" });
    });

    it("selects for a team-only member with two teams", async () => {
        await caller([[T.closed, "member"]], [T.closedTeamA, T.closedTeamB]);

        expect(await getEntryControl()).toEqual({ status: "Select" });
    });

    it("selects for a member who can't open their org and has no team", async () => {
        await caller([[T.closed, "member"]]);

        expect(await getEntryControl()).toEqual({ status: "Select" });
    });

    it("selects for an org plus a team in another org", async () => {
        await caller(
            [
                [T.open, "admin"],
                [T.closed, "member"],
            ],
            [T.closedTeamA],
        );

        expect(await getEntryControl()).toEqual({ status: "Select" });
    });

    it("selects while an invitation is pending", async () => {
        const inviter = await caller([[T.open, "admin"]]);
        // Last, so the session is theirs: without the invitation they'd proceed to `open`.
        const { email } = await caller([[T.open, "admin"]]);
        await mocks.db.organizationInvitation.create({
            data: {
                id: InvitationId.create(),
                organizationId: T.closed,
                inviterId: inviter.id,
                role: "member",
                email,
                status: "pending",
                expiresAt: new Date("2099-01-01T00:00:00Z"),
            },
        });

        expect(await getEntryControl()).toEqual({ status: "Select" });
    });
});
