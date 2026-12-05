/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { SkillPackageAvailabilityBadge } from "@/components/ui/status-badge";
import { useOrganization } from "@/hooks/use-organization";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { SkillPackage } from "@/lib/schemas/skill-package";
import { trpc } from "@/trpc/client";

/**
 * The packages this organisation subscribes to, and the published ones it doesn't.
 */
export function SkillTrack_Packages_List() {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();

    const { data: packages } = useSuspenseQuery(
        trpc.skillPackageSubscriptions.listPackages.queryOptions({
            organizationId: organization.id,
        }),
    );

    // `listPackages` only returns a withdrawn package to a subscriber, so every withdrawn row
    // lands in Subscribed.
    const subscribed = packages.filter((pkg) => pkg.subscription);

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Packages</Saratoga.Title>
            </Saratoga.Header>

            <Ranger.List
                id="skill-track-packages"
                noun="packages"
                records={packages.toSorted((a, b) => a.name.localeCompare(b.name))}
                rowLink={(pkg) => ({
                    href: scopedRoute(
                        {
                            organization: "/orgs/[slug]/skill-track/packages/[package_id]",
                            team: "/teams/[slug]/skill-track/packages/[package_id]",
                        },
                        { package_id: pkg.id },
                    ),
                    sharedName: `skill-package-name-${pkg.id}`,
                    badges: <SkillPackageAvailabilityBadge skillPackage={pkg} />,
                })}
                defaultTab={subscribed.length > 0 ? "subscribed" : "available"}
                tabs={[
                    {
                        value: "subscribed",
                        label: "Subscribed",
                        noun: "subscribed packages",
                        filter: (pkg) => !!pkg.subscription,
                        emptyMessage: "Not subscribed to any packages yet.",
                    },
                    {
                        value: "available",
                        label: "Available",
                        noun: "available packages",
                        filter: (pkg) => !pkg.subscription,
                        emptyMessage: subscribed.some((pkg) => SkillPackage.isAvailable(pkg))
                            ? "Subscribed to every published package."
                            : "No packages are published yet.",
                    },
                ]}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (pkg) => pkg.name,
                        search: (pkg) => pkg.name,
                        width: 3,
                    },
                    {
                        id: "publisher",
                        header: "Publisher",
                        cell: (pkg) => pkg.organization.name,
                        search: (pkg) => pkg.organization.name,
                        stacked: true,
                        width: 2,
                    },
                    {
                        id: "skills",
                        header: "Skills",
                        cell: (pkg) => pkg.skillCount,
                    },
                    // How popular a package is only matters when choosing one to subscribe to.
                    {
                        id: "subscriptions",
                        header: "Subscriptions",
                        cell: (pkg) => pkg.subscriptionCount,
                        width: 1.5,
                        tabs: ["available"],
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
