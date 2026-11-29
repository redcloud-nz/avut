/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOptionalTeam, useOptionalTeamSlug } from "@/hooks/use-team";

/**
 * The current team scope's slug when `d4hTeamId` is the D4H team the team links to, else `null`.
 * The D4H team, member and item pages live only in team scope, under the team linked to that D4H
 * team, so a D4H record shown anywhere else has no page to link to.
 */
export function useOwnD4HTeamSlug(d4hTeamId: number): string | null {
    const team = useOptionalTeam();
    const teamSlug = useOptionalTeamSlug();
    if (team?.d4h?.d4hTeamId !== d4hTeamId) return null;
    return teamSlug;
}
