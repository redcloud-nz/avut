/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { I3AuditRef } from "@/lib/schemas/i3-audit";

import { EntityLink } from "./entity-link";

export type I3AuditLinkProps = {
    audit: I3AuditRef;
};

/** Links to the audit's page, by its member's name. */
export function I3AuditLink({ audit }: I3AuditLinkProps) {
    const organization = useOrganization();

    return (
        <EntityLink
            href={route("/orgs/[slug]/d4h-i3/audits/[audit_id]", {
                slug: organization.slug,
                audit_id: audit.id,
            })}
            title={audit.memberName}
            type="Audit"
        />
    );
}
