/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { PersonLink } from "@/components/entity-links/person-link";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { type PersonData } from "@/lib/schemas/person";
import { trpc } from "@/trpc/client";

export function AdminModule_Users_List() {
    const organization = useOrganization();

    const { data: members } = useSuspenseQuery(
        trpc.organizations.listMembers.queryOptions({ organizationId: organization.id }),
    );

    const { data: personLinks } = useSuspenseQuery(
        trpc.users.listPersonLinks.queryOptions({ organizationId: organization.id }),
    );

    const personByUserId = new Map<string, PersonData>(
        personLinks.map((link) => [link.userId, link.person]),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Users</Saratoga.Title>
                <Saratoga.Actions></Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="users"
                noun="users"
                records={members.toSorted((a, b) => a.user.name.localeCompare(b.user.name))}
                rowLink={(member) => ({
                    href: route("/orgs/[slug]/admin/users/[user_id]", {
                        slug: organization.slug,
                        user_id: member.user.id,
                    }),
                    sharedName: `user-name-${member.user.id}`,
                })}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (member) => member.user.name,
                        search: (member) => member.user.name,
                        width: 2,
                    },
                    {
                        id: "email",
                        header: "Email",
                        cell: (member) => member.user.email,
                        search: (member) => member.user.email,
                        optional: "shown",
                        stacked: true,
                        width: 2,
                    },
                    {
                        id: "person",
                        header: "Person",
                        cell: (member) => {
                            const person = personByUserId.get(member.user.id);
                            if (!person)
                                return <span className="text-muted-foreground">&mdash;</span>;
                            return <PersonLink person={person} />;
                        },
                        search: (member) => personByUserId.get(member.user.id)?.name,
                        width: 2,
                    },
                    {
                        id: "roles",
                        header: "Roles",
                        cell: (member) => OrganizationRole.formatList(member.role),
                        stacked: true,
                        width: 2,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
