/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";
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
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { useTeamSlug } from "@/hooks/use-team";
import { Permissions } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { trpc } from "@/trpc/client";

// The comparison reads the team's D4H members and items and `i3.listTemplateFits`.
const COMPARE_PERMISSIONS: Permissions = { d4hEquipment: ["view"], i3Item: ["issue"] };

/**
 * The organization's bundles, read-only, each linking to its comparison with the team's linked
 * D4H team (a team-scope I3 module list, so no trail). Without the comparison's permissions the
 * names are plain text.
 */
export function D4HI3Module_TeamBundleList() {
    const organization = useOrganization();
    const teamSlug = useTeamSlug();
    const canCompare = useHasPermission(COMPARE_PERMISSIONS);

    const { data: bundles } = useSuspenseQuery(
        trpc.i3Bundles.listBundles.queryOptions({ organizationId: organization.id }),
    );

    type RowData = (typeof bundles)[number];

    const columns = useMemo(
        () =>
            Kaga.defineColumns<RowData>((col) => [
                col.accessor("name", {
                    header: "Name",
                    cell: (ctx) =>
                        canCompare ? (
                            <Link
                                href={route("/teams/[slug]/d4h-i3/bundles/[bundle_id]", {
                                    slug: teamSlug,
                                    bundle_id: ctx.row.original.id,
                                })}
                                className="hover:underline"
                            >
                                {ctx.getValue()}
                            </Link>
                        ) : (
                            ctx.getValue()
                        ),
                    enableColumnFilter: false,
                }),
                col.accessor("description", {
                    header: "Description",
                    cell: (ctx) => ctx.getValue() || "—",
                    enableColumnFilter: false,
                    enableSorting: false,
                }),
            ]),
        [canCompare, teamSlug],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: bundles,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
            sorting: [{ id: "name", desc: false }],
        },
    });

    return (
        <div>
            <Kaga.TableToolbar table={table} />
            <Kaga.Table table={table} />
            <Kaga.TablePagination table={table} />
        </div>
    );
}
