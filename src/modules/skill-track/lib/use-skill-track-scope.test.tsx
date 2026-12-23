/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { renderHook } from "@testing-library/react";

import { TeamProvider } from "@/hooks/use-team";
import { OrganizationId } from "@/lib/schemas/organization";
import { TeamData, TeamId } from "@/lib/schemas/team";

import { useSkillTrackScope } from "./use-skill-track-scope";

/** A promise `use()` reads at once, as React marks one it has already seen resolve. */
function fulfilled<T>(value: T): Promise<T> {
    return Object.assign(Promise.resolve(value), { status: "fulfilled", value });
}

const team = TeamData.schema.parse({
    id: TeamId.create(),
    name: "Rescue Team",
    slug: "rescue",
    description: "",
    tags: [],
    properties: {},
    organizationId: OrganizationId.create(),
    createdAt: new Date().toISOString(),
    updatedAt: null,
    d4h: null,
});

describe("useSkillTrackScope", () => {
    it("is team scope, with the team, under a TeamProvider", () => {
        const wrapper = ({ children }: { children: ReactNode }) => (
            <TeamProvider team={fulfilled(team)} teamSlug={fulfilled("rescue")}>
                {children}
            </TeamProvider>
        );
        expect(renderHook(() => useSkillTrackScope(), { wrapper }).result.current).toEqual({
            scope: "team",
            team,
        });
    });

    // Org scope has no TeamProvider, and neither has a page outside both scopes (the `/docs`
    // demos): both read as org scope.
    it("is org scope without a TeamProvider", () => {
        expect(renderHook(() => useSkillTrackScope()).result.current).toEqual({
            scope: "organization",
        });
    });

    it("returns the same object across renders", () => {
        const { result, rerender } = renderHook(() => useSkillTrackScope());
        const first = result.current;
        rerender();
        expect(result.current).toBe(first);
    });
});
