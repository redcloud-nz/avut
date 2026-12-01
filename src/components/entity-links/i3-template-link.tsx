/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useScopedRoute } from "@/hooks/use-scoped-route";
import { I3TemplateRef } from "@/lib/schemas/i3-template";

import { EntityLink } from "./entity-link";

export type I3TemplateLinkProps = {
    template: I3TemplateRef;
};

/** Links to the template's page in the current scope: the org's, or the team's read-only one. */
export function I3TemplateLink({ template }: I3TemplateLinkProps) {
    const scopedRoute = useScopedRoute();

    return (
        <EntityLink
            href={scopedRoute(
                {
                    organization: "/orgs/[slug]/d4h-i3/templates/[template_id]",
                    team: "/teams/[slug]/d4h-i3/templates/[template_id]",
                },
                { template_id: template.id },
            )}
            title={template.name}
            type="Template"
        />
    );
}
