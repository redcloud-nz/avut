/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import Artie from "@/components/art/artie";
import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import { Show } from "@/components/show";
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import { route } from "@/lib/routes";
import { OrganizationData } from "@/lib/schemas/organization";
import { trpc } from "@/trpc/client";

import { SkillPackageBuilder_CreatePackage_Dialog } from "./create-package";
import { SkillPackageBuilder_ImportPackage_Dialog } from "./import-package";

interface SkillPackageBuilder_Packages_ListProps {
    organization: OrganizationData;
}

export function SkillPackageBuilder_Packages_List({
    organization,
}: SkillPackageBuilder_Packages_ListProps) {
    const { data: skillPackages, dataUpdatedAt } = useSuspenseQuery(
        trpc.skillPackageBuilder.listPackages.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Skill Packages</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ skillPackage: ["create"] }}>
                        <SkillPackageBuilder_ImportPackage_Dialog />
                        <SkillPackageBuilder_CreatePackage_Dialog />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>
            <Show
                when={skillPackages.length > 0}
                fallback={
                    <Empty>
                        <EmptyMedia>
                            <Artie pose="Empty" size="sm" />
                        </EmptyMedia>
                        <EmptyHeader>
                            <EmptyTitle>No skill packages yet.</EmptyTitle>
                            <EmptyDescription>
                                Your organisation does not have any skill packages yet.
                            </EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                }
            >
                <Ranger.List
                    id="skill-packages"
                    noun="skill packages"
                    records={skillPackages.toSorted((a, b) => a.name.localeCompare(b.name))}
                    recordsUpdatedAt={dataUpdatedAt}
                    rowLink={(skillPackage) => ({
                        href: route("/orgs/[slug]/skill-package-builder/packages/[package_id]", {
                            slug: organization.slug,
                            package_id: skillPackage.id,
                        }),
                        sharedName: `skill-package-builder-package-name-${skillPackage.id}`,
                        queryKey: trpc.skillPackageBuilder.getPackage.queryKey({
                            organizationId: organization.id,
                            skillPackageId: skillPackage.id,
                        }),
                    })}
                    tabs={[
                        {
                            value: "active",
                            label: "Active",
                            noun: "active skill packages",
                            filter: (skillPackage) => skillPackage.status === "Active",
                        },
                        {
                            value: "archived",
                            label: "Archived",
                            noun: "archived skill packages",
                            filter: (skillPackage) => skillPackage.status === "Archived",
                        },
                    ]}
                    columns={[
                        {
                            id: "name",
                            header: "Name",
                            cell: (skillPackage) => skillPackage.name,
                            search: (skillPackage) => skillPackage.name,
                            width: 2,
                        },
                        {
                            id: "description",
                            header: "Description",
                            cell: (skillPackage) => skillPackage.description,
                            search: (skillPackage) => skillPackage.description,
                            stacked: true,
                            width: 3,
                        },
                        {
                            id: "published",
                            header: "Published",
                            cell: (skillPackage) => (skillPackage.published ? "Yes" : "No"),
                        },
                    ]}
                />
            </Show>
        </Saratoga.Root>
    );
}
