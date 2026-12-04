/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { D4HEquipmentModel, D4HEquipmentModelRef } from "@/lib/schemas/d4h/equipment-model";
import { scopedRoute } from "@/lib/scoped-routes";

import { EntityLink } from "./entity-link";
import { useD4HCatalogueLinkScope } from "./use-d4h-catalogue-link-scope";

export type D4HEquipmentModelLinkProps = {
    /** `owner`, when known, is shown in the hover card. */
    model: D4HEquipmentModelRef & Partial<Pick<D4HEquipmentModel, "owner">>;
};

/**
 * Links to the model's page in the current scope: the team's D4H pages in team scope,
 * the org's in org scope. In team scope, a record another D4H team owns is plain text (it isn't in
 * the team's catalogue).
 */
export function D4HEquipmentModelLink({ model }: D4HEquipmentModelLinkProps) {
    const { owner } = model;
    const linkScope = useD4HCatalogueLinkScope(owner);

    if (linkScope === null) return <>{model.title}</>;

    return (
        <EntityLink
            href={scopedRoute(
                linkScope,
                {
                    organization: "/orgs/[slug]/d4h/models/[model_id]",
                    team: "/teams/[slug]/d4h/models/[model_id]",
                },
                { model_id: String(model.id) },
            )}
            title={model.title}
            type="D4H Equipment Model"
        >
            {owner && <span className="text-muted-foreground">Owned by {owner.title}</span>}
        </EntityLink>
    );
}
