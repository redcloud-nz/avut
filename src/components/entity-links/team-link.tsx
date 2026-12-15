/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { canOpenOrganizationScope } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { TeamRef } from "@/lib/schemas/team";

import { EntityLink } from "./entity-link";

export type TeamLinkProps = {
    team: TeamRef;
};

/**
 * The team's name, linked to its org admin page. Plain text for a caller who can't open the org
 * scope (team-only roles, #528), since the link would 404 for them.
 */
export function TeamLink({ team }: TeamLinkProps) {
    const { roles, ...organization } = useOrganization();

    if (!canOpenOrganizationScope(roles)) return <>{team.name}</>;

    return (
        <EntityLink
            href={route("/orgs/[slug]/admin/teams/[team_id]", {
                slug: organization.slug,
                team_id: team.id,
            })}
            title={team.name}
        />
    );
}
