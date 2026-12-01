/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useScopedRoute } from "@/hooks/use-scoped-route";
import { D4HEquipmentBrand, D4HEquipmentBrandRef } from "@/lib/schemas/d4h/equipment-brand";

import { EntityLink } from "./entity-link";

export type D4HEquipmentBrandLinkProps = {
    /** `owner`, when known, is shown in the hover card. */
    brand: D4HEquipmentBrandRef & Partial<Pick<D4HEquipmentBrand, "owner">>;
};

/**
 * Links to the brand's page in the current scope: the team's D4H pages in team scope,
 * the org's in org scope.
 */
export function D4HEquipmentBrandLink({ brand }: D4HEquipmentBrandLinkProps) {
    const scopedRoute = useScopedRoute();
    const { owner } = brand;

    return (
        <EntityLink
            href={scopedRoute(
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
