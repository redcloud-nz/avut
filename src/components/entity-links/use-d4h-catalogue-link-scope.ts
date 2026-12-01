/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useCurrentScope } from "@/hooks/use-current-scope";
import { useOrganization } from "@/hooks/use-organization";
import { useScopeD4HTeamId } from "@/hooks/use-scope-d4h-team-id";
import type { ScopeRef } from "@/lib/modules";

/** A catalogue record's owner, as far as the link needs it. */
type CatalogueOwner = { resourceType: "Team" | "Organisation"; id: number };

/**
 * The scope a D4H catalogue link (category, type, brand, model) points into. Normally the current
 * one. In team scope, a record owned by another D4H team isn't in the linked team's catalogue, so
 * its team page would be not found: link to the org page instead. A record with no known owner
 * stays in the current scope (almost every catalogue record is organisation-owned, and those a team
 * context returns).
 */
export function useD4HCatalogueLinkScope(owner: CatalogueOwner | undefined): ScopeRef {
    const current = useCurrentScope();
    const organization = useOrganization();
    const scopeTeamId = useScopeD4HTeamId();

    if (current?.scope !== "organization" && current?.scope !== "team") {
        throw new Error("D4H catalogue links must be used inside an organization or team scope");
    }

    const ownedByAnotherTeam =
        current.scope === "team" && owner?.resourceType === "Team" && owner.id !== scopeTeamId;

    return ownedByAnotherTeam
        ? { scope: "organization", slug: organization.slug }
        : { scope: current.scope, slug: current.slug };
}
