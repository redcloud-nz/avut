/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderHook } from "@testing-library/react";

import { useScopeD4HTeamId } from "./use-scope-d4h-team-id";

let scope: { scope: string; slug?: string } | null = null;
let team: { d4h: { d4hTeamId: number } | null } | null = null;

vi.mock("@/hooks/use-current-scope", () => ({ useCurrentScope: () => scope }));
vi.mock("@/hooks/use-team", () => ({ useOptionalTeam: () => team }));

describe("useScopeD4HTeamId", () => {
    beforeEach(() => {
        scope = null;
        team = null;
    });

    it("is undefined in org scope", () => {
        scope = { scope: "organization", slug: "acme" };
        expect(renderHook(() => useScopeD4HTeamId()).result.current).toBeUndefined();
    });

    it("is the linked D4H team id in a linked team's scope", () => {
        scope = { scope: "team", slug: "rescue" };
        team = { d4h: { d4hTeamId: 42 } };
        expect(renderHook(() => useScopeD4HTeamId()).result.current).toBe(42);
    });

    it("is null in an unlinked team's scope", () => {
        scope = { scope: "team", slug: "rescue" };
        team = { d4h: null };
        expect(renderHook(() => useScopeD4HTeamId()).result.current).toBeNull();
    });
});
