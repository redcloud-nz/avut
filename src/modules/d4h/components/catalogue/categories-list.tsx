/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQueries } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { D4HOwner } from "@/components/d4h/d4h-owner";
import { useD4HCatalogueLinkScopes } from "@/components/entity-links/use-d4h-catalogue-link-scope";
import { useOrganization } from "@/hooks/use-organization";
import { useScopeD4HTeamId } from "@/hooks/use-scope-d4h-team-id";
import { scopedRoute } from "@/lib/scoped-routes";
import { trpc } from "@/trpc/client";

/** Every D4H equipment category in the scope's teams, with how many types each holds. */
export function D4HModule_Categories_List() {
    const organization = useOrganization();
    const teamId = useScopeD4HTeamId() ?? undefined;
    const linkScopes = useD4HCatalogueLinkScopes();

    const [{ data: categories }, { data: kinds }] = useSuspenseQueries({
        queries: [
            trpc.d4hApi.listEquipmentCategories.queryOptions({
                organizationId: organization.id,
                teamId,
            }),
            trpc.d4hApi.listEquipmentKinds.queryOptions({
                organizationId: organization.id,
                teamId,
            }),
        ],
    });

    const typeCounts = new Map<number, number>();
    for (const kind of kinds) {
        typeCounts.set(kind.category.id, (typeCounts.get(kind.category.id) ?? 0) + 1);
    }

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Equipment Categories</Saratoga.Title>
            </Saratoga.Header>

            <Ranger.List
                id="d4h-categories"
                noun="equipment categories"
                records={categories.toSorted((a, b) => a.title.localeCompare(b.title))}
                rowLink={(category) => {
                    const linkScope = linkScopes(category.owner);
                    if (!linkScope) return null;

                    return {
                        href: scopedRoute(
                            linkScope,
                            {
                                organization: "/orgs/[slug]/d4h/categories/[category_id]",
                                team: "/teams/[slug]/d4h/categories/[category_id]",
                            },
                            { category_id: String(category.id) },
                        ),
                        sharedName: `d4h-category-title-${category.id}`,
                    };
                }}
                columns={[
                    {
                        id: "title",
                        header: "Title",
                        cell: (category) => category.title,
                        search: (category) => category.title,
                        width: 3,
                    },
                    {
                        id: "types",
                        header: "Types",
                        cell: (category) => typeCounts.get(category.id) ?? 0,
                    },
                    {
                        id: "owner",
                        header: "Owner",
                        cell: (category) => <D4HOwner owner={category.owner} />,
                        stacked: true,
                        width: 3,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
