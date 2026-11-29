/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOptionalTeam, useOptionalTeamSlug } from "@/hooks/use-team";
import { route } from "@/lib/routes";
import { D4HEquipmentKindRef } from "@/lib/schemas/d4h/equipment-kind";

import { EntityLink } from "./entity-link";

export type D4HIssuedTypeLinkProps = {
    type: D4HEquipmentKindRef;
};

/**
 * Links an equipment type to D4H I3's page of the items of that type issued to the current team's
 * linked D4H team. Outside team scope, or in a team with no D4H link, the title is plain text.
 */
export function D4HIssuedTypeLink({ type }: D4HIssuedTypeLinkProps) {
    const team = useOptionalTeam();
    const teamSlug = useOptionalTeamSlug();

    if (!teamSlug || !team?.d4h) return <>{type.title}</>;

    return (
        <EntityLink
            href={route("/teams/[slug]/d4h-i3/issued-types/[type_id]", {
                slug: teamSlug,
                type_id: String(type.id),
            })}
            title={type.title}
            type="D4H Issued Type"
        />
    );
}
