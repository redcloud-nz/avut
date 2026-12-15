/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import { Badge } from "@/components/ui/badge";
import { route } from "@/lib/routes";
import { OrganizationData } from "@/lib/schemas/organization";
import { trpc } from "@/trpc/client";

import { AdminModule_CreatePerson_Dialog } from "./create-person";

interface AdminModule_PersonnelListProps {
    organization: OrganizationData;
}

/**
 * List of personnel in the organization.
 */
export function AdminModule_Personnel_List({ organization }: AdminModule_PersonnelListProps) {
    const { data: personnel, dataUpdatedAt } = useSuspenseQuery(
        trpc.personnel.listPersonnel.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Personnel</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ person: ["create"] }}>
                        <AdminModule_CreatePerson_Dialog />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="personnel"
                noun="personnel"
                records={personnel.toSorted((a, b) => a.name.localeCompare(b.name))}
                recordsUpdatedAt={dataUpdatedAt}
                rowLink={(person) => ({
                    href: route("/orgs/[slug]/admin/personnel/[person_id]", {
                        slug: organization.slug,
                        person_id: person.id,
                    }),
                    sharedName: `person-name-${person.id}`,
                    queryKey: trpc.personnel.getPerson.queryKey({
                        organizationId: organization.id,
                        personId: person.id,
                    }),
                })}
                tabs={[
                    {
                        value: "active",
                        label: "Active",
                        noun: "active personnel",
                        filter: (person) => person.status === "Active",
                    },
                    {
                        value: "archived",
                        label: "Archived",
                        noun: "archived personnel",
                        filter: (person) => person.status === "Archived",
                    },
                ]}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (person) => person.name,
                        search: (person) => person.name,
                        width: 2,
                    },
                    {
                        id: "email",
                        header: "Email",
                        cell: (person) => person.email,
                        search: (person) => person.email,
                        optional: "shown",
                        stacked: true,
                        width: 3,
                    },
                    {
                        id: "tags",
                        header: "Tags",
                        cell: (person) => (
                            <span className="flex flex-wrap gap-1">
                                {person.tags.map((tag) => (
                                    <Badge key={tag} variant="outline">
                                        {tag}
                                    </Badge>
                                ))}
                            </span>
                        ),
                        optional: "hidden",
                        width: 2,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
