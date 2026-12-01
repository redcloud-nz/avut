/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Teams_TeamUsers_List } from "@/components/teams/team-users-list";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

/** Org admin's Users page for a team (`/orgs/[slug]/admin/teams/[team_id]/users`). */
export function AdminModule_TeamUsers_List({ teamId }: { teamId: TeamId }) {
    const organization = useOrganization();

    const { data: team } = useSuspenseQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );

    return (
        <Teams_TeamUsers_List
            teamId={teamId}
            title={`Users of ${team.name}`}
            breadcrumbs={[
                {
                    label: "Teams",
                    href: route("/orgs/[slug]/admin/teams", { slug: organization.slug }),
                },
                {
                    label: team.name,
                    href: route("/orgs/[slug]/admin/teams/[team_id]", {
                        slug: organization.slug,
                        team_id: teamId,
                    }),
                },
            ]}
        />
    );
}
