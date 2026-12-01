/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useScopedRoute } from "@/hooks/use-scoped-route";
import { I3BundleRef } from "@/lib/schemas/i3-bundle";

import { EntityLink } from "./entity-link";

export type I3BundleLinkProps = {
    bundle: I3BundleRef;
};

/** Links to the bundle's page in the current scope: the org's, or the team's read-only one. */
export function I3BundleLink({ bundle }: I3BundleLinkProps) {
    const scopedRoute = useScopedRoute();

    return (
        <EntityLink
            href={scopedRoute(
                {
                    organization: "/orgs/[slug]/d4h-i3/bundles/[bundle_id]",
                    team: "/teams/[slug]/d4h-i3/bundles/[bundle_id]",
                },
                { bundle_id: bundle.id },
            )}
            title={bundle.name}
            type="Bundle"
        />
    );
}
