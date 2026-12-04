/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { PersonRef } from "@/lib/schemas/person";

import { EntityLink } from "./entity-link";

export type PersonLinkProps = {
    person: PersonRef;
};

export function PersonLink({ person }: PersonLinkProps) {
    const organization = useOrganization();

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
