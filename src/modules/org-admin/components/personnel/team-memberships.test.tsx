/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSuspenseQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";

import { PersonId } from "@/lib/schemas/person";
import { TeamId } from "@/lib/schemas/team";
import { TeamMembershipId } from "@/lib/schemas/team-membership";

import { AdminModule_Person_TeamMemberships_Section } from "./team-memberships";

const state = vi.hoisted(() => ({ canDelete: true }));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-query")>()),
    useSuspenseQuery: vi.fn(),
}));
vi.mock("@/trpc/client", () => ({
    trpc: { teams: { listTeamMemberships: { queryOptions: vi.fn(() => ({})) } } },
}));
vi.mock("@/hooks/use-organization", () => ({
    useOrganization: () => ({ id: "org", slug: "acme", roles: ["admin"] }),
}));
vi.mock("@/hooks/use-has-permission", () => ({ useHasPermission: () => state.canDelete }));
vi.mock("@/components/protect", () => ({ Protect: () => null }));
vi.mock("@/components/ui/record-card-timestamp", () => ({ RecordCardTimestamp: () => null }));
vi.mock("@/components/teams/remove-team-member", () => ({
    Teams_RemoveTeamMember_Dialog: () => null,
}));

function membership(teamName: string, d4h: object | null) {
    const team = { id: TeamId.create(), name: teamName };
    return { id: TeamMembershipId.create(), team, d4h, updatedAt: "2026-12-01T00:00:00.000Z" };
}

function renderSection(memberships: unknown[]) {
    vi.mocked(useSuspenseQuery).mockReturnValue({ data: memberships } as never);
    render(
        <NuqsTestingAdapter>
            <AdminModule_Person_TeamMemberships_Section
                person={{ id: PersonId.create(), name: "Amy" }}
            />
        </NuqsTestingAdapter>,
    );
}

describe("AdminModule_Person_TeamMemberships_Section", () => {
    beforeEach(() => {
        state.canDelete = true;
    });
    afterEach(cleanup);

    it("shows a card per team by name, with D4H details only where there are some", () => {
        renderSection([
            membership("Bravo", null),
            membership("Alpha", { d4hMemberId: 12, d4hStatus: "OPERATIONAL", d4hPosition: "Lead" }),
        ]);

        expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
            "Alpha",
            "Bravo",
        ]);
        expect(screen.getAllByText("D4H Member ID")).toHaveLength(1);
        expect(screen.getByText("Lead")).toBeTruthy();
    });

    it("hides the card's menu from a viewer who can't remove members", () => {
        state.canDelete = false;
        renderSection([membership("Alpha", null)]);
        expect(screen.queryByLabelText("Alpha membership actions")).toBeNull();
    });

    it("says so when the person is on no team", () => {
        renderSection([]);
        expect(screen.getByText("Not a member of any team.")).toBeTruthy();
    });
});
