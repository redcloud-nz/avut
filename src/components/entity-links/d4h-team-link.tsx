/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { route } from "@/lib/routes";
import { D4HTeamRef } from "@/lib/schemas/d4h/team";

import { EntityLink } from "./entity-link";
import { useOwnD4HTeamSlug } from "./use-own-d4h-team-slug";

export type D4HTeamLinkProps = {
    team: D4HTeamRef;
};

/**
 * Links a D4H team to the current team's D4H page when it's the team's own linked D4H team;
 * anywhere else (org scope, another team) its title is plain text.
 */
export function D4HTeamLink({ team }: D4HTeamLinkProps) {
    const teamSlug = useOwnD4HTeamSlug(team.id);

    if (teamSlug === null) return <>{team.title}</>;

    return (
        <EntityLink
            href={route("/teams/[slug]/d4h", { slug: teamSlug })}
            title={team.title}
            type="D4H Team"
        />
    );
}
