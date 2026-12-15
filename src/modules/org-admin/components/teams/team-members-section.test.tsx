/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { QueryClient, QueryClientProvider, useSuspenseQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";

import { OrganizationId } from "@/lib/schemas/organization";
import { PersonId } from "@/lib/schemas/person";
import { TeamId, type TeamData } from "@/lib/schemas/team";
import { TeamMembershipId } from "@/lib/schemas/team-membership";

import { AdminModule_Team_Members_Section } from "./team-members-section";

// Next's App Router brings its own React, which has ViewTransition. The installed one doesn't.
vi.mock("react", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react")>()),
    ViewTransition: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-query")>()),
    useSuspenseQuery: vi.fn(),
}));
vi.mock("@/trpc/client", () => ({
    trpc: { teams: { listTeamMemberships: { queryOptions: vi.fn(() => ({})) } } },
}));
vi.mock("@/hooks/use-organization", () => ({
    useOrganization: () => ({ id: OrganizationId.create(), slug: "acme" }),
}));
vi.mock("@/components/protect", () => ({ Protect: () => null }));

type Status = "Active" | "Archived" | "Deleted";

function row(name: string, membershipStatus: Status, personStatus: Status) {
    const personId = PersonId.create();
    return {
        id: TeamMembershipId.create(),
        personId,
        status: membershipStatus,
        person: { id: personId, name, email: `${name}@example.com`, status: personStatus },
        d4h: { d4hMemberId: 1, d4hStatus: "OPERATIONAL", d4hPosition: "Mentor" },
    };
}

function renderSection(d4h: object | null) {
    vi.mocked(useSuspenseQuery).mockReturnValue({
        data: [
            row("Ben", "Active", "Active"),
            row("Amy", "Active", "Active"),
            row("Cat", "Archived", "Active"),
            row("Dan", "Active", "Archived"),
        ],
    } as never);
    const team = { id: TeamId.create(), status: "Active", d4h } as unknown as TeamData;
    render(
        <QueryClientProvider client={new QueryClient()}>
            <NuqsTestingAdapter>
                <AdminModule_Team_Members_Section team={team} />
            </NuqsTestingAdapter>
        </QueryClientProvider>,
    );
}

describe("AdminModule_Team_Members_Section", () => {
    afterEach(cleanup);

    it("lists the active memberships of active people by name, each linking to their person", () => {
        renderSection(null);

        const links = screen.getAllByRole("link");
        expect(links.map((link) => link.textContent)).toEqual(["Amy", "Ben"]);
        expect(links[0]?.getAttribute("href")).toMatch(/^\/orgs\/acme\/admin\/personnel\//);
        // Cat's membership is archived (its tab), Dan himself is archived (nowhere).
        expect(screen.getByRole("tab", { name: /Archived/ }).textContent).toContain("1");
    });

    it("shows the D4H columns only for a team linked to D4H", () => {
        renderSection(null);
        expect(screen.queryByText("D4H Status")).toBeNull();
        cleanup();

        renderSection({ d4hTeamId: 6 });
        expect(screen.getByText("D4H Status")).toBeTruthy();
        expect(screen.queryByText("Email")).toBeNull();
    });
});
