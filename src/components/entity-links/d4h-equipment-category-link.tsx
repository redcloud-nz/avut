/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import {
    D4HEquipmentCategory,
    D4HEquipmentCategoryRef,
} from "@/lib/schemas/d4h/equipment-category";
import { scopedRoute } from "@/lib/scoped-routes";

import { EntityLink } from "./entity-link";
import { useD4HCatalogueLinkScope } from "./use-d4h-catalogue-link-scope";

export type D4HEquipmentCategoryLinkProps = {
    /** `owner`, when known, is shown in the hover card. */
    category: D4HEquipmentCategoryRef & Partial<Pick<D4HEquipmentCategory, "owner">>;
};

/**
 * Links to the category's page in the current scope: the team's D4H pages in team scope,
 * the org's in org scope. In team scope, a record another D4H team owns is plain text (it isn't in
 * the team's catalogue).
 */
export function D4HEquipmentCategoryLink({ category }: D4HEquipmentCategoryLinkProps) {
    const { owner } = category;
    const linkScope = useD4HCatalogueLinkScope(owner);

    if (linkScope === null) return <>{category.title}</>;

    return (
        <EntityLink
            href={scopedRoute(
                linkScope,
                {
                    organization: "/orgs/[slug]/d4h/categories/[category_id]",
                    team: "/teams/[slug]/d4h/categories/[category_id]",
                },
                { category_id: String(category.id) },
            )}
            title={category.title}
            type="D4H Equipment Category"
        >
            {owner && <span className="text-muted-foreground">Owned by {owner.title}</span>}
        </EntityLink>
    );
}
