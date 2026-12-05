/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";

import { Ranger, type RangerColumn } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { PersonLink } from "@/components/entity-links/person-link";
import { InvitationExpiry } from "@/components/invitations/invitation-expiry";
import { Protect } from "@/components/protect";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import type { Permissions } from "@/lib/permissions";
import { route } from "@/lib/routes";
import type { OrganizationInvitationData } from "@/lib/schemas/organization-invitation";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { type PersonData } from "@/lib/schemas/person";
import { trpc, type RouterOutput } from "@/trpc/client";

import { AdminModule_CreateInvitation_Dialog } from "../invitations/create-invitation";
import { AdminModule_Invitation_Menu } from "../invitations/invitation-menu";

/** A row on the Users tab has a `member`, and one on the Invitations tab an `invitation`. */
type Row = {
    id: string;
    roles: string | OrganizationRole[];
    member?: RouterOutput["organizations"]["listMembers"][number];
    invitation?: OrganizationInvitationData;
};

// Module-level, so `useHasPermission`'s memo sees the same object each render.
const INVITATIONS_VIEW: Permissions = { invitation: ["view"] };

/**
 * The organisation's users, with its pending invitations on a second tab. Some roles can see users
 * but not invitations: they get the users alone, without tabs.
 */
export function AdminModule_Users_List() {
    const organization = useOrganization();
    const { formatDateTime } = usePreferences();
    const canViewInvitations = useHasPermission(INVITATIONS_VIEW);

    const { data: members } = useSuspenseQuery(
        trpc.organizations.listMembers.queryOptions({ organizationId: organization.id }),
    );

    const { data: personLinks } = useSuspenseQuery(
        trpc.users.listPersonLinks.queryOptions({ organizationId: organization.id }),
    );

    // One query or none, as a suspense query can't be disabled.
    const invitationQueries = canViewInvitations
        ? [trpc.invitations.listInvitations.queryOptions({ organizationId: organization.id })]
        : [];
    const invitations = useSuspenseQueries({ queries: invitationQueries }).flatMap(
        (query) => query.data,
    );

    const personByUserId = new Map<string, PersonData>(
        personLinks.map((link) => [link.userId, link.person]),
    );

    const users: Row[] = members
        .toSorted((a, b) => a.user.name.localeCompare(b.user.name))
        .map((member) => ({ id: member.user.id, roles: member.role, member }));
    // Newest first, as `listInvitations` returns them.
    const pending: Row[] = invitations
        .filter((invitation) => invitation.status === "pending")
        .map((invitation) => ({ id: invitation.id, roles: invitation.roles, invitation }));

    const invitationColumns = (columns: RangerColumn<Row>[]) =>
        canViewInvitations ? columns.map((column) => ({ ...column, tabs: ["invitations"] })) : [];

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Users</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ invitation: ["create"] }}>
                        <AdminModule_CreateInvitation_Dialog />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="users"
                noun="users"
                records={[...users, ...pending]}
                rowLink={({ member }) =>
                    member
                        ? {
                              href: route("/orgs/[slug]/admin/users/[user_id]", {
                                  slug: organization.slug,
                                  user_id: member.user.id,
                              }),
                              sharedName: `user-name-${member.user.id}`,
                          }
                        : null
                }
                rowAction={({ invitation }) =>
                    invitation && <AdminModule_Invitation_Menu invitation={invitation} />
                }
                tabs={
                    canViewInvitations
                        ? [
                              {
                                  value: "users",
                                  label: "Users",
                                  noun: "users",
                                  filter: (row) => !!row.member,
                              },
                              {
                                  value: "invitations",
                                  label: "Invitations",
                                  noun: "invitations",
                                  filter: (row) => !!row.invitation,
                                  emptyMessage: "No pending invitations",
                              },
                          ]
                        : undefined
                }
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: ({ member }) => member?.user.name,
                        search: ({ member }) => member?.user.name,
                        width: 2,
                        tabs: ["users"],
                    },
                    {
                        id: "email",
                        header: "Email",
                        cell: ({ member }) => member?.user.email,
                        search: ({ member }) => member?.user.email,
                        optional: "shown",
                        stacked: true,
                        width: 3,
                        tabs: ["users"],
                    },
                    {
                        id: "person",
                        header: "Person",
                        cell: ({ id }) => {
                            const person = personByUserId.get(id);
                            if (!person)
                                return <span className="text-muted-foreground">&mdash;</span>;
                            return <PersonLink person={person} />;
                        },
                        search: ({ id }) => personByUserId.get(id)?.name,
                        width: 2,
                        tabs: ["users"],
                    },
                    ...invitationColumns([
                        {
                            id: "invited-email",
                            header: "Email",
                            cell: ({ invitation }) => invitation?.email,
                            search: ({ invitation }) => invitation?.email,
                            width: 3,
                        },
                    ]),
                    {
                        id: "roles",
                        header: "Roles",
                        cell: ({ roles }) => OrganizationRole.formatList(roles),
                        stacked: true,
                        width: 3,
                    },
                    ...invitationColumns([
                        {
                            id: "created",
                            header: "Created",
                            cell: ({ invitation }) =>
                                invitation && formatDateTime(invitation.createdAt),
                            width: 2,
                        },
                        {
                            id: "expires",
                            header: "Expires",
                            cell: ({ invitation }) =>
                                invitation && <InvitationExpiry invitation={invitation} />,
                            stacked: true,
                            width: 2,
                        },
                    ]),
                ]}
            />
        </Saratoga.Root>
    );
}
