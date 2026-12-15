/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Skill Track's action cards on the Admin person and team pages: who sees which button.
 */

import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSuspenseQuery } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";

import type { Permissions } from "@/lib/permissions";
import { PersonId } from "@/lib/schemas/person";
import { TeamId } from "@/lib/schemas/team";

import { SkillTrack_Person_ActionsCard } from "./person-actions-card";
import { SkillTrack_Team_ActionsCard } from "./team-actions-card";

const state = vi.hoisted(() => ({ moduleEnabled: true, granted: [] as string[] }));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@tanstack/react-query")>()),
    useSuspenseQuery: vi.fn(),
}));
vi.mock("@/trpc/client", () => ({
    trpc: {
        personnel: { getPerson: { queryOptions: vi.fn(() => ({})) } },
        teams: { getTeam: { queryOptions: vi.fn(() => ({})) } },
    },
}));
vi.mock("@/hooks/use-organization", () => ({
    useOrganization: () => ({
        id: "org",
        slug: "acme",
        isModuleEnabled: () => state.moduleEnabled,
    }),
}));
vi.mock("@/hooks/use-has-permission", () => ({
    useHasPermission: (permissions: Permissions) =>
        Object.entries(permissions).every(([resource, actions]) =>
            (actions as readonly string[]).every((action) =>
                state.granted.includes(`${resource}:${action}`),
            ),
        ),
}));
vi.mock("./create-check", () => ({
    createCheckPermissions: () => ({ skillCheck: ["create"], person: ["view"] }),
    SkillTrack_CreateCheck_DialogContent: () => null,
}));
vi.mock("./create-session", () => ({
    SkillTrack_CreateSession_Dialog: () => <button type="button">New session</button>,
}));

const ID = { person: PersonId.create(), team: TeamId.create() };
const ALL = [
    "person:view",
    "team:view",
    "skillCheck:view",
    "skillCheck:create",
    "skillCheckSession:create",
];

function renderCard(card: ReactNode, status = "Active") {
    vi.mocked(useSuspenseQuery).mockReturnValue({
        data: { id: "record", status },
    } as never);
    return render(<NuqsTestingAdapter>{card}</NuqsTestingAdapter>).container;
}

describe.each([
    {
        name: "SkillTrack_Person_ActionsCard",
        card: <SkillTrack_Person_ActionsCard personId={ID.person} />,
        create: "Add skill check",
    },
    {
        name: "SkillTrack_Team_ActionsCard",
        card: <SkillTrack_Team_ActionsCard teamId={ID.team} />,
        create: "New session",
    },
])("$name", ({ card, create }) => {
    beforeEach(() => {
        state.moduleEnabled = true;
        state.granted = ALL;
    });
    afterEach(cleanup);

    it("offers the create button and the reports", () => {
        renderCard(card);
        expect(screen.getByText(create)).toBeTruthy();
        expect(screen.getByText("Competency report")).toBeTruthy();
    });

    it("leaves out the create button for a viewer who can only read reports", () => {
        state.granted = ["person:view", "team:view", "skillCheck:view"];
        renderCard(card);
        expect(screen.queryByText(create)).toBeNull();
        expect(screen.getByText("Competency report")).toBeTruthy();
    });

    it("renders nothing without permissions, for an archived record or with the module off", () => {
        state.granted = [];
        expect(renderCard(card).textContent).toBe("");
        state.granted = ALL;
        expect(renderCard(card, "Archived").textContent).toBe("");
        state.moduleEnabled = false;
        expect(renderCard(card).textContent).toBe("");
    });
});
