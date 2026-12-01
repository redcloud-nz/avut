/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useCurrentScope } from "@/hooks/use-current-scope";
import { useOptionalTeam } from "@/hooks/use-team";

/**
 * The D4H team the current scope reads, for the `teamId` input of the D4H catalogue and task
 * procedures: the linked `d4hTeamId` in team scope, `undefined` (every team the token reaches)
 * anywhere else. In a team scope with no D4H link it is `null`, which callers treat as nothing to
 * query; the team D4H pages render nothing when unlinked, so it doesn't arise there today.
 */
export function useScopeD4HTeamId(): number | null | undefined {
    const current = useCurrentScope();
    const team = useOptionalTeam();

    if (current?.scope !== "team") return undefined;
    return team?.d4h?.d4hTeamId ?? null;
}
