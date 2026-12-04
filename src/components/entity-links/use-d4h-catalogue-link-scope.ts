/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useCurrentScope } from "@/hooks/use-current-scope";
import { useScopeD4HTeamId } from "@/hooks/use-scope-d4h-team-id";
import type { ScopeRef } from "@/lib/modules";

/** A catalogue record's owner, as far as the link needs it. */
type CatalogueOwner = { resourceType: "Team" | "Organisation"; id: number };

/**
 * The scope a D4H catalogue link (category, type, brand, model) points into. Normally the current
 * one. `null` means there's no page to link to: in team scope, a record owned by another D4H team
 * isn't in the linked team's catalogue, and the org's pages aren't open to every team user. A record
 * with no known owner stays in the current scope (almost every catalogue record is
 * organisation-owned, and those a team context returns).
 */
export function useD4HCatalogueLinkScope(owner: CatalogueOwner | undefined): ScopeRef | null {
    const current = useCurrentScope();
    const scopeTeamId = useScopeD4HTeamId();

    if (current?.scope !== "organization" && current?.scope !== "team") {
        throw new Error("D4H catalogue links must be used inside an organization or team scope");
    }

    const ownedByAnotherTeam =
        current.scope === "team" && owner?.resourceType === "Team" && owner.id !== scopeTeamId;

    return ownedByAnotherTeam ? null : { scope: current.scope, slug: current.slug };
}
