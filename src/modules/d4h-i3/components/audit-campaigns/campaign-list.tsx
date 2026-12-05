/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useMemo } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { I3AuditCampaignLink } from "@/components/entity-links/i3-audit-campaign-link";
import { TeamLink } from "@/components/entity-links/team-link";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

import { describeSubmitted } from "./campaign-labels";
import { D4HI3Module_CreateAuditCampaign_Dialog } from "./create-campaign-dialog";

/**
 * The organization's audit campaigns, newest first, or only one team's with `teamId` (team scope),
 * which leaves out the Team column and fixes the New Campaign dialog's team. A top-level page of
 * the module, so no trail.
 */
export function D4HI3Module_AuditCampaignList({ teamId }: { teamId?: TeamId }) {
    const organization = useOrganization();
    const { formatDateTime } = usePreferences();
    const canCreate = useHasPermission({ i3Audit: ["create"] });
    // `TeamLink` leads to the org admin team page, which the I3 roles can't open.
    const canViewTeam = useHasPermission({ team: ["view"] });

    const { data: i3AuditCampaigns } = useSuspenseQuery(
        trpc.i3AuditCampaigns.listCampaigns.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );

    type RowData = (typeof i3AuditCampaigns)[number];

    const columns = useMemo(
        () =>
            Kaga.defineColumns<RowData>((col) => [
                col.accessor("name", {
                    header: "Name",
                    cell: (ctx) => <I3AuditCampaignLink campaign={ctx.row.original} />,
                    enableColumnFilter: false,
                }),
                // One team's list leaves the column out.
                ...(teamId
                    ? []
                    : [
                          col.accessor((row) => row.team.name, {
                              id: "team",
                              header: "Team",
                              cell: (ctx) =>
                                  canViewTeam ? (
                                      <TeamLink team={ctx.row.original.team} />
                                  ) : (
                                      ctx.getValue()
                                  ),
                              enableColumnFilter: false,
                          }),
                      ]),
                col.accessor("status", {
                    header: "Status",
                    cell: (ctx) => ctx.getValue(),
                    enableColumnFilter: true,
                    enableSorting: false,
                    enableGlobalFilter: false,
                    filterFn: Kaga.filterFns.oneOf,
                    meta: {
                        columnOptions: [
                            { label: "Active", value: "Active" },
                            { label: "Archived", value: "Archived" },
                        ],
                    },
                }),
                col.accessor("sentAt", {
                    // A `Member` campaign starts when it's sent, an `Officer` one when it's created.
                    header: "Started",
                    cell: (ctx) => {
                        const sentAt = ctx.getValue();
                        return sentAt ? (
                            <time dateTime={sentAt.toISOString()}>{formatDateTime(sentAt)}</time>
                        ) : (
                            "Draft"
                        );
                    },
                    enableColumnFilter: false,
                    enableGlobalFilter: false,
                }),
                col.display({
                    id: "submitted",
                    header: "Submitted",
                    cell: (ctx) => describeSubmitted(ctx.row.original.counts),
                }),
            ]),
        [formatDateTime, teamId, canViewTeam],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: i3AuditCampaigns,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        initialState: {
            columnFilters: [{ id: "status", value: ["Active"] }],
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
        },
    });

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Audit Campaigns</Saratoga.Title>
                {canCreate && (
                    <Saratoga.Actions>
                        <D4HI3Module_CreateAuditCampaign_Dialog teamId={teamId} />
                    </Saratoga.Actions>
                )}
            </Saratoga.Header>
            <div>
                <Kaga.TableToolbar table={table} />
                <Kaga.Table table={table} />
                <Kaga.TablePagination table={table} />
            </div>
        </Saratoga.Root>
    );
}
