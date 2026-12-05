/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { trpc } from "@/trpc/client";

/**
 * The organization's bundles, each opening its page in the current scope: the org's, or the team's
 * read-only one, which links on to the comparison with the team's linked D4H team.
 */
export function D4HI3Module_BundleList() {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();

    const { data: bundles } = useSuspenseQuery(
        trpc.i3Bundles.listBundles.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <Ranger.List
            id="i3-bundles"
            noun="bundles"
            records={bundles.toSorted((a, b) => a.name.localeCompare(b.name))}
            rowLink={(bundle) => ({
                href: scopedRoute(
                    {
                        organization: "/orgs/[slug]/d4h-i3/bundles/[bundle_id]",
                        team: "/teams/[slug]/d4h-i3/bundles/[bundle_id]",
                    },
                    { bundle_id: bundle.id },
                ),
                sharedName: `i3-bundle-name-${bundle.id}`,
            })}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    cell: (bundle) => bundle.name,
                    search: (bundle) => bundle.name,
                    width: 3,
                },
                {
                    id: "description",
                    header: "Description",
                    cell: (bundle) => bundle.description || "—",
                    search: (bundle) => bundle.description,
                    stacked: true,
                    width: 4,
                },
                {
                    id: "templates",
                    width: 2,
                    header: "Templates",
                    cell: (bundle) => bundle.templateCount,
                },
            ]}
        />
    );
}
