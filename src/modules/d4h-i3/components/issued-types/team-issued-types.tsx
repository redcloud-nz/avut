/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { notFound } from "next/navigation";
import { Fragment } from "react";
import * as R from "remeda";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { D4HEquipmentCategoryLink } from "@/components/entity-links/d4h-equipment-category-link";
import { D4HIssuedTypeLink } from "@/components/entity-links/d4h-issued-type-link";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import {
    Table,
    TableBody,
    TableCell,
    TableHeadCell,
    TableHeader,
    TablePanel,
    TableRow,
} from "@/components/ui/table";
import { useOrganization } from "@/hooks/use-organization";
import { trpc } from "@/trpc/client";

/**
 * The equipment types issued to the members of a team's linked D4H team, grouped by category,
 * with how many of each are issued (a team-scope I3 module list, so no trail).
 */
export function D4HI3Module_TeamIssuedTypes({ teamId }: { teamId: number }) {
    const organization = useOrganization();

    const { data: teams } = useSuspenseQuery(
        trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }),
    );

    // Check the team before reading its items, so a team the token can't reach shows the
    // not-found panel.
    const team = teams.find((t) => t.id === teamId);
    if (!team) notFound();

    const { data: categories } = useSuspenseQuery(
        trpc.d4hApi.listEquipmentCategories.queryOptions({ organizationId: organization.id }),
    );
    const { data: items } = useSuspenseQuery(
        trpc.d4hApi.listTeamIssuedEquipment.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );

    const groups = R.pipe(
        items,
        R.groupBy((item) => item.category.id),
        R.entries(),
        R.map(([categoryId, categoryItems]) => {
            const category = categories.find((c) => c.id === Number(categoryId));
            return {
                id: Number(categoryId),
                // Missing from the category list: the header falls back to plain text.
                category,
                title: category?.title ?? `Category #${categoryId}`,
                types: R.pipe(
                    categoryItems,
                    R.groupBy((item) => item.kind.id),
                    R.values(),
                    R.map((typeItems) => ({
                        id: typeItems[0].kind.id,
                        title: typeItems[0].kind.title,
                        count: typeItems.length,
                    })),
                    R.sortBy((type) => type.title),
                ),
            };
        }),
        R.sortBy((group) => group.title),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Issued Types</Saratoga.Title>
            </Saratoga.Header>
            {groups.length === 0 ? (
                <Empty>
                    <EmptyDescription>
                        No equipment is issued to members of {team.title}.
                    </EmptyDescription>
                </Empty>
            ) : (
                <TablePanel>
                    <Table>
                        <TableHeader>
                            <TableRow className="hover:bg-transparent">
                                <TableHeadCell>Type</TableHeadCell>
                                <TableHeadCell className="w-32 text-center">
                                    Issued Count
                                </TableHeadCell>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {groups.map((group) => (
                                <Fragment key={group.id}>
                                    <TableRow className="bg-table-group hover:bg-table-group">
                                        <TableHeadCell colSpan={2}>
                                            {group.category ? (
                                                <D4HEquipmentCategoryLink
                                                    category={group.category}
                                                />
                                            ) : (
                                                group.title
                                            )}
                                        </TableHeadCell>
                                    </TableRow>
                                    {group.types.map((type) => (
                                        <TableRow key={type.id}>
                                            <TableCell className="pl-6">
                                                <D4HIssuedTypeLink type={type} />
                                            </TableCell>
                                            <TableCell className="text-center">
                                                {type.count}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </Fragment>
                            ))}
                        </TableBody>
                    </Table>
                </TablePanel>
            )}
        </Saratoga.Root>
    );
}
