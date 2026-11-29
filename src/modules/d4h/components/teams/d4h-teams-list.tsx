/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useMemo } from "react";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { D4HTeamLink } from "@/components/entity-links/d4h-team-link";
import { EntityLink } from "@/components/entity-links/entity-link";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { Permissions } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { TeamData } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

const TEAM_VIEW: Permissions = { team: ["view"] };

/**
 * The D4H teams the viewer's personal token can reach. With `team: ["view"]`, an AVUT Team
 * column shows every AVUT team linked to each, linking to that team's D4H page when the viewer
 * holds a grant on it.
 */
export function D4HModule_Teams_List() {
    const organization = useOrganization();
    const canViewTeams = useHasPermission(TEAM_VIEW);

    const { data: d4hTeams } = useSuspenseQuery(
        trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }),
    );
    // Not suspense: `listTeams` needs `team: ["view"]`, so it's only read when that holds.
    const { data: avutTeams } = useQuery({
        ...trpc.teams.listTeams.queryOptions({ organizationId: organization.id }),
        enabled: canViewTeams,
    });
    const { data: teamGrants } = useSuspenseQuery(trpc.user.listTeamGrants.queryOptions());

    const rows = useMemo(() => {
        // Several AVUT teams can link the same D4H team (`team_d4h` is unique only on `teamId`).
        const avutTeamsByD4HTeamId = new Map<number, TeamData[]>();
        for (const team of avutTeams ?? []) {
            if (!team.d4h) continue;
            const linked = avutTeamsByD4HTeamId.get(team.d4h.d4hTeamId);
            if (linked) linked.push(team);
            else avutTeamsByD4HTeamId.set(team.d4h.d4hTeamId, [team]);
        }
        const grantSlugByTeamId = new Map(teamGrants.map((g) => [g.team.id, g.team.slug]));

        return d4hTeams.map((d4hTeam) => ({
            ...d4hTeam,
            avutTeams: (avutTeamsByD4HTeamId.get(d4hTeam.id) ?? []).map((team) => ({
                id: team.id,
                name: team.name,
                slug: grantSlugByTeamId.get(team.id) ?? null,
            })),
        }));
    }, [d4hTeams, avutTeams, teamGrants]);

    const columns = useMemo(
        () =>
            Kaga.defineColumns<(typeof rows)[number]>((columnHelper) => [
                columnHelper.accessor("title", {
                    header: "Name",
                    cell: (ctx) => <D4HTeamLink team={ctx.row.original} />,
                    enableGlobalFilter: true,
                    enableSorting: true,
                    enableColumnFilter: false,
                }),
                canViewTeams
                    ? columnHelper.accessor((row) => row.avutTeams.map((t) => t.name).join(", "), {
                          id: "avutTeam",
                          header: "AVUT Team",
                          cell: (ctx) => (
                              <span className="flex flex-wrap gap-x-2">
                                  {ctx.row.original.avutTeams.map((team) =>
                                      // A bare `EntityLink`, not `TeamLink`: `TeamLink` goes to the
                                      // team's org admin page, and this column is the way into the
                                      // team's own D4H page, which needs a grant.
                                      team.slug === null ? (
                                          <span key={team.id}>{team.name}</span>
                                      ) : (
                                          <EntityLink
                                              key={team.id}
                                              href={route("/teams/[slug]/d4h", { slug: team.slug })}
                                              title={team.name}
                                              type="Team"
                                          />
                                      ),
                                  )}
                              </span>
                          ),
                          enableGlobalFilter: true,
                          enableSorting: true,
                          enableColumnFilter: false,
                      })
                    : null,
            ]),
        [canViewTeams],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: rows,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        getSortedRowModel: getSortedRowModel(),
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
            sorting: [{ id: "title", desc: false }],
        },
    });

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Teams</Saratoga.Title>
            </Saratoga.Header>
            <div>
                <Kaga.TableToolbar table={table} />
                <Kaga.Table table={table} />
                <Kaga.TablePagination table={table} />
            </div>
        </Saratoga.Root>
    );
}
