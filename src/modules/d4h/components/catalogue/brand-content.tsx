/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { notFound } from "next/navigation";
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
import { D4HOwner } from "@/components/d4h/d4h-owner";
import { SharedName } from "@/components/drilldown-transition";
import { D4HEquipmentModelLink } from "@/components/entity-links/d4h-equipment-model-link";
import { CardContent } from "@/components/ui/card";
import {
    DataItem,
    DataItemDateValue,
    DataItemTitle,
    DataItemValue,
    DataList,
} from "@/components/ui/data-item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { useBackHotkey } from "@/hooks/use-back-hotkey";
import { useOrganization } from "@/hooks/use-organization";
import { useScopeD4HTeamId } from "@/hooks/use-scope-d4h-team-id";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { D4HEquipmentModel } from "@/lib/schemas/d4h/equipment-model";
import {
    D4HModule_OpenRecordInD4H_Button,
    ownerTeamId,
} from "@/modules/d4h/components/open-in-d4h-button";
import { trpc } from "@/trpc/client";

/** One D4H equipment brand: its details and its models. */
export function D4HModule_Brand_Content({ brandId }: { brandId: number }) {
    const organization = useOrganization();
    const scopeTeamId = useScopeD4HTeamId() ?? undefined;
    const scopedRoute = useScopedRoute();

    const { data: brands } = useSuspenseQuery(
        trpc.d4hApi.listEquipmentBrands.queryOptions({
            organizationId: organization.id,
            teamId: scopeTeamId,
        }),
    );
    const { data: allModels } = useSuspenseQuery(
        trpc.d4hApi.listEquipmentModels.queryOptions({
            organizationId: organization.id,
            teamId: scopeTeamId,
        }),
    );

    const listHref = scopedRoute(
        { organization: "/orgs/[slug]/d4h/brands", team: "/teams/[slug]/d4h/brands" },
        {},
    );
    useBackHotkey(listHref, "Equipment Brands");

    const brand = brands.find((b) => b.id === brandId);
    if (!brand) notFound();

    const models = useMemo(
        () => allModels.filter((model) => model.brand.id === brandId),
        [allModels, brandId],
    );

    const columns = useMemo(
        () =>
            Kaga.defineColumns<D4HEquipmentModel>((columnHelper) => [
                columnHelper.accessor("title", {
                    header: "Title",
                    cell: (ctx) => <D4HEquipmentModelLink model={ctx.row.original} />,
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
        data: models,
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
            <Saratoga.Breadcrumbs drillUp items={[{ label: "Equipment Brands", href: listHref }]} />
            <Saratoga.Header>
                <Saratoga.Title>
                    <SharedName name={`d4h-brand-title-${brand.id}`}>{brand.title}</SharedName>
                </Saratoga.Title>
                <Saratoga.Actions>
                    <D4HModule_OpenRecordInD4H_Button
                        record="brand"
                        id={brand.id}
                        teamId={ownerTeamId(brand.owner) ?? scopeTeamId}
                    />
                </Saratoga.Actions>
            </Saratoga.Header>
            <div className="flex flex-col gap-4">
                <RecordCard label="D4H Equipment Brand">
                    <CardContent>
                        <DataList>
                            <RecordCardId label="D4H ID" id={String(brand.id)} />
                            <DataItem>
                                <DataItemTitle>Title</DataItemTitle>
                                <DataItemValue>{brand.title}</DataItemValue>
                            </DataItem>
                            <DataItem>
                                <DataItemTitle>Owner</DataItemTitle>
                                <DataItemValue>
                                    <D4HOwner owner={brand.owner} />
                                </DataItemValue>
                            </DataItem>
                            <DataItem>
                                <DataItemTitle>Updated</DataItemTitle>
                                <DataItemDateValue date={brand.updatedAt} />
                            </DataItem>
                        </DataList>
                    </CardContent>
                </RecordCard>
                <div>
                    <div className="mb-2 text-lg font-semibold">Models</div>
                    <Kaga.TableToolbar table={table} />
                    <Kaga.Table table={table} />
                    <Kaga.TablePagination table={table} />
                </div>
            </div>
        </Saratoga.Root>
    );
}
