/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { D4HEquipmentKind, D4HEquipmentKindRef } from "@/lib/schemas/d4h/equipment-kind";
import { scopedRoute } from "@/lib/scoped-routes";

import { EntityLink } from "./entity-link";
import { useD4HCatalogueLinkScope } from "./use-d4h-catalogue-link-scope";

export type D4HEquipmentTypeLinkProps = {
    /**
     * D4H calls equipment types "kinds" (`EquipmentKind`); users see "Type". `owner`, when
     * known, is shown in the hover card.
     */
    type: D4HEquipmentKindRef & Partial<Pick<D4HEquipmentKind, "owner">>;
};

/**
 * Links to the type's page in the current scope: the team's D4H pages in team scope,
 * the org's in org scope. In team scope, a record another D4H team owns is plain text (it isn't in
 * the team's catalogue).
 */
export function D4HEquipmentTypeLink({ type }: D4HEquipmentTypeLinkProps) {
    const { owner } = type;
    const linkScope = useD4HCatalogueLinkScope(owner);

    if (linkScope === null) return <>{type.title}</>;

    return (
        <EntityLink
            href={scopedRoute(
                linkScope,
                {
                    organization: "/orgs/[slug]/d4h/types/[type_id]",
                    team: "/teams/[slug]/d4h/types/[type_id]",
                },
                { type_id: String(type.id) },
            )}
            title={type.title}
            type="D4H Equipment Type"
        >
            {owner && <span className="text-muted-foreground">Owned by {owner.title}</span>}
        </EntityLink>
    );
}
