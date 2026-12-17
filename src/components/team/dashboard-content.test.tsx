/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it, vi } from "vitest";

import { useSuspenseQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";

import { OrganizationId } from "@/lib/schemas/organization";
import { PersonId } from "@/lib/schemas/person";
import { TeamId } from "@/lib/schemas/team";
import { TeamMembershipId } from "@/lib/schemas/team-membership";

import { MembersTotal } from "./dashboard-content";

vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-query")>()),
    useSuspenseQuery: vi.fn(),
}));
vi.mock("@/trpc/client", () => ({
    trpc: { teams: { listTeamMemberships: { queryOptions: vi.fn(() => ({})) } } },
}));
vi.mock("@/hooks/use-organization", () => ({
    useOrganization: () => ({ id: OrganizationId.create() }),
}));
vi.mock("@/hooks/use-team", () => ({
    useTeam: () => ({ id: TeamId.create() }),
    useTeamSlug: () => "team-a",
}));

type Status = "Active" | "Archived" | "Deleted";

function row(name: string, membershipStatus: Status, personStatus: Status) {
    return {
        id: TeamMembershipId.create(),
        status: membershipStatus,
        person: { id: PersonId.create(), name, email: null, status: personStatus },
        d4h: null,
    };
}

describe("MembersTotal", () => {
    it("counts only Active memberships of Active people", () => {
        vi.mocked(useSuspenseQuery).mockReturnValue({
            data: [
                row("Amy Active", "Active", "Active"),
                row("Ann Active", "Active", "Active"),
                row("Arnie Archived-membership", "Archived", "Active"),
                row("Pat Archived-person", "Active", "Archived"),
                row("Bea Binned-person", "Active", "Deleted"),
            ],
        } as never);

        render(
            <ul>
                <MembersTotal />
            </ul>,
        );

        expect(screen.getByText("2")).toBeTruthy();
        expect(screen.getByRole("link").getAttribute("href")).toBe("/teams/team-a/admin/members");
    });
});
