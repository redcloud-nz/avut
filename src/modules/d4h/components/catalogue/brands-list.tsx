/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { D4HOwner } from "@/components/d4h/d4h-owner";
import { useD4HCatalogueLinkScopes } from "@/components/entity-links/use-d4h-catalogue-link-scope";
import { useOrganization } from "@/hooks/use-organization";
import { useScopeD4HTeamId } from "@/hooks/use-scope-d4h-team-id";
import { scopedRoute } from "@/lib/scoped-routes";
import { trpc } from "@/trpc/client";

/** Every D4H equipment brand in the scope's teams, with its model count. */
export function D4HModule_Brands_List() {
    const organization = useOrganization();
    const teamId = useScopeD4HTeamId() ?? undefined;
    const linkScopes = useD4HCatalogueLinkScopes();

    const { data: brands } = useSuspenseQuery(
        trpc.d4hApi.listEquipmentBrands.queryOptions({ organizationId: organization.id, teamId }),
    );
    const { data: models } = useSuspenseQuery(
        trpc.d4hApi.listEquipmentModels.queryOptions({ organizationId: organization.id, teamId }),
    );

    const modelCounts = new Map<number, number>();
    for (const model of models) {
        modelCounts.set(model.brand.id, (modelCounts.get(model.brand.id) ?? 0) + 1);
    }

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Equipment Brands</Saratoga.Title>
            </Saratoga.Header>

            <Ranger.List
                id="d4h-brands"
                noun="equipment brands"
                records={brands.toSorted((a, b) => a.title.localeCompare(b.title))}
                rowLink={(brand) => {
                    const linkScope = linkScopes(brand.owner);
                    if (!linkScope) return null;

                    return {
                        href: scopedRoute(
                            linkScope,
                            {
                                organization: "/orgs/[slug]/d4h/brands/[brand_id]",
                                team: "/teams/[slug]/d4h/brands/[brand_id]",
                            },
                            { brand_id: String(brand.id) },
                        ),
                        sharedName: `d4h-brand-title-${brand.id}`,
                    };
                }}
                columns={[
                    {
                        id: "title",
                        header: "Title",
                        cell: (brand) => brand.title,
                        search: (brand) => brand.title,
                        width: 3,
                    },
                    {
                        id: "models",
                        header: "Models",
                        cell: (brand) => modelCounts.get(brand.id) ?? 0,
                    },
                    {
                        id: "owner",
                        header: "Owner",
                        cell: (brand) => <D4HOwner owner={brand.owner} />,
                        stacked: true,
                        width: 3,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
