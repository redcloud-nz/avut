/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { D4HEquipmentBrand, D4HEquipmentBrandRef } from "@/lib/schemas/d4h/equipment-brand";
import { scopedRoute } from "@/lib/scoped-routes";

import { EntityLink } from "./entity-link";
import { useD4HCatalogueLinkScope } from "./use-d4h-catalogue-link-scope";

export type D4HEquipmentBrandLinkProps = {
    /** `owner`, when known, is shown in the hover card. */
    brand: D4HEquipmentBrandRef & Partial<Pick<D4HEquipmentBrand, "owner">>;
};

/**
 * Links to the brand's page in the current scope: the team's D4H pages in team scope,
 * the org's in org scope. In team scope, a record another D4H team owns is plain text (it isn't in
 * the team's catalogue).
 */
export function D4HEquipmentBrandLink({ brand }: D4HEquipmentBrandLinkProps) {
    const { owner } = brand;
    const linkScope = useD4HCatalogueLinkScope(owner);

    if (linkScope === null) return <>{brand.title}</>;

    return (
        <EntityLink
            href={scopedRoute(
                linkScope,
                {
                    organization: "/orgs/[slug]/d4h/brands/[brand_id]",
                    team: "/teams/[slug]/d4h/brands/[brand_id]",
                },
                { brand_id: String(brand.id) },
            )}
            title={brand.title}
            type="D4H Equipment Brand"
        >
            {owner && <span className="text-muted-foreground">Owned by {owner.title}</span>}
        </EntityLink>
    );
}
