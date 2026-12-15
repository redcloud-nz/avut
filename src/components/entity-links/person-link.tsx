/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { canOpenOrganizationScope } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { PersonRef } from "@/lib/schemas/person";

import { EntityLink } from "./entity-link";

export type PersonLinkProps = {
    person: PersonRef;
};

/**
 * The person's name, linked to its org admin page. Plain text for a caller who can't open the org
 * scope (team-only roles, #528), since the link would 404 for them.
 */
export function PersonLink({ person }: PersonLinkProps) {
    const { roles, ...organization } = useOrganization();

    if (!canOpenOrganizationScope(roles)) return <>{person.name}</>;

    return (
        <EntityLink
            href={route("/orgs/[slug]/admin/personnel/[person_id]", {
                slug: organization.slug,
                person_id: person.id,
            })}
            title={person.name}
        />
    );
}
