/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { notFound } from "next/navigation";
import { useMemo } from "react";

import { useSuspenseQueries } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { D4HOwner } from "@/components/d4h/d4h-owner";
import { SharedName } from "@/components/drilldown-transition";
import { D4HEquipmentTypeLink } from "@/components/entity-links/d4h-equipment-type-link";
import { CardContent } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { useBackHotkey } from "@/hooks/use-back-hotkey";
import { useOrganization } from "@/hooks/use-organization";
import { useScopeD4HTeamId } from "@/hooks/use-scope-d4h-team-id";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { D4HEquipmentKind } from "@/lib/schemas/d4h/equipment-kind";
import {
    D4HModule_OpenRecordInD4H_Button,
    ownerTeamId,
} from "@/modules/d4h/components/open-in-d4h-button";
import { trpc } from "@/trpc/client";

/** One D4H equipment category: its details and the types in it. */
export function D4HModule_Category_Content({ categoryId }: { categoryId: number }) {
    const organization = useOrganization();
    const scopeTeamId = useScopeD4HTeamId() ?? undefined;
    const scopedRoute = useScopedRoute();

    const [{ data: categories }, { data: kinds }] = useSuspenseQueries({
        queries: [
            trpc.d4hApi.listEquipmentCategories.queryOptions({
                organizationId: organization.id,
                teamId: scopeTeamId,
            }),
            trpc.d4hApi.listEquipmentKinds.queryOptions({
                organizationId: organization.id,
                teamId: scopeTeamId,
            }),
        ],
    });

    const listHref = scopedRoute(
        { organization: "/orgs/[slug]/d4h/categories", team: "/teams/[slug]/d4h/categories" },
        {},
    );
    useBackHotkey(listHref, "Equipment Categories");

    const category = categories.find((c) => c.id === categoryId);
    if (!category) notFound();

    const types = useMemo(
        () => kinds.filter((kind) => kind.category.id === categoryId),
        [kinds, categoryId],
    );

    const columns = useMemo(
        () =>
            Kaga.defineColumns<D4HEquipmentKind>((columnHelper) => [
                columnHelper.accessor("title", {
                    header: "Title",
                    cell: (ctx) => <D4HEquipmentTypeLink type={ctx.row.original} />,
                    enableGlobalFilter: true,
                    enableSorting: true,
                    enableColumnFilter: false,
                }),
                columnHelper.accessor("owner.title", {
                    header: "Owner",
                    cell: (ctx) => <D4HOwner owner={ctx.row.original.owner} />,
                    enableGlobalFilter: false,
                    enableSorting: true,
                    enableColumnFilter: false,
                }),
            ]),
        [],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: types,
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
            <Saratoga.Breadcrumbs
                drillUp
                items={[{ label: "Equipment Categories", href: listHref }]}
            />
            <Saratoga.Header>
                <Saratoga.Title>
                    <SharedName name={`d4h-category-title-${category.id}`}>
                        {category.title}
                    </SharedName>
                </Saratoga.Title>
                <Saratoga.Actions>
                    <D4HModule_OpenRecordInD4H_Button
                        record="category"
                        id={category.id}
                        teamId={ownerTeamId(category.owner) ?? scopeTeamId}
                    />
                </Saratoga.Actions>
            </Saratoga.Header>
            <div className="flex flex-col gap-4">
                <RecordCard label="D4H Equipment Category">
                    <CardContent>
                        <DataList>
                            <RecordCardId label="D4H ID" id={String(category.id)} />
                            <DataItem>
                                <DataItemTitle>Title</DataItemTitle>
                                <DataItemValue>{category.title}</DataItemValue>
                            </DataItem>
                            <DataItem>
                                <DataItemTitle>Owner</DataItemTitle>
                                <DataItemValue>
                                    <D4HOwner owner={category.owner} />
                                </DataItemValue>
                            </DataItem>
                        </DataList>
                    </CardContent>
                </RecordCard>
                <div>
                    <div className="mb-2 text-lg font-semibold">Types</div>
                    <Kaga.TableToolbar table={table} />
                    <Kaga.Table table={table} />
                    <Kaga.TablePagination table={table} />
                </div>
            </div>
        </Saratoga.Root>
    );
}
