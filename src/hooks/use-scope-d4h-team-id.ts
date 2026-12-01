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
 * anywhere else. In a team scope with no D4H link it is `null`. Callers may fold `null` into
 * `undefined` (every team): an unlinked team's D4H pages never render their content (the page
 * returns `null` and the layout shows the not-linked state), so the fold never reaches a query.
 */
export function useScopeD4HTeamId(): number | null | undefined {
    const current = useCurrentScope();
    const team = useOptionalTeam();

    if (current?.scope !== "team") return undefined;
    return team?.d4h?.d4hTeamId ?? null;
}
