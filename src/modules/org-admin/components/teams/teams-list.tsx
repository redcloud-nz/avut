/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { trpc } from "@/trpc/client";

import { AdminModule_CreateTeam_Dialog } from "./create-team";

/**
 * List of teams in the organization.
 */
export function AdminModule_Teams_List() {
    const organization = useOrganization();

    const { data: teams, dataUpdatedAt } = useSuspenseQuery(
        trpc.teams.listTeams.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Teams</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ team: ["create"] }}>
                        <AdminModule_CreateTeam_Dialog />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="teams"
                noun="teams"
                records={teams.toSorted((a, b) => a.name.localeCompare(b.name))}
                recordsUpdatedAt={dataUpdatedAt}
                rowLink={(team) => ({
                    href: route("/orgs/[slug]/admin/teams/[team_id]", {
                        slug: organization.slug,
                        team_id: team.id,
                    }),
                    sharedName: `team-name-${team.id}`,
                    queryKey: trpc.teams.getTeam.queryKey({
                        organizationId: organization.id,
                        teamId: team.id,
                    }),
                })}
                tabs={[
                    {
                        value: "active",
                        label: "Active",
                        noun: "active teams",
                        filter: (team) => team.status === "Active",
                    },
                    {
                        value: "archived",
                        label: "Archived",
                        noun: "archived teams",
                        filter: (team) => team.status === "Archived",
                    },
                ]}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (team) => team.name,
                        search: (team) => team.name,
                        width: 2,
                    },
                    {
                        id: "slug",
                        header: "Slug",
                        cell: (team) =>
                            team.slug ? <span className="font-mono">{team.slug}</span> : "None",
                        search: (team) => team.slug,
                        optional: "hidden",
                    },
                    {
                        id: "description",
                        header: "Description",
                        cell: (team) => team.description,
                        search: (team) => team.description,
                        stacked: true,
                        width: 3,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
