/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { ReactNode, useRef } from "react";

import { useSuspenseQueries } from "@tanstack/react-query";

import { Ranger, type RangerColumn } from "@/components/blocks/ranger";
import { Saratoga, type SaratogaBreadcrumb } from "@/components/blocks/saratoga";
import { OrgUserLink } from "@/components/entity-links/org-user-link";
import { ObjectIcons } from "@/components/icons";
import { InvitationExpiry } from "@/components/invitations/invitation-expiry";
import { OrganizationRoles_UpdateMemberRoles_Dialog } from "@/components/organization-roles/update-member-roles";
import { Protect } from "@/components/protect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import type { OrganizationInvitationData } from "@/lib/schemas/organization-invitation";
import type { TeamId } from "@/lib/schemas/team";
import type { TeamUserData } from "@/lib/schemas/team-user";
import { trpc } from "@/trpc/client";

import { Teams_GrantTeamAccess_Dialog } from "./grant-team-access";
import { Teams_RevokeTeamAccess_Dialog } from "./revoke-team-access";

/** A row on the Users tab has a `grant`, and one on the Invitations tab an `invitation`. */
type Row = { id: string; grant?: TeamUserData; invitation?: OrganizationInvitationData };

/**
 * A team's Users page: the users granted access to the team (`TeamUser`), with **Grant Access**
 * and an edit-roles and a revoke button on each row, for team admin (`/teams/[slug]/admin/users`).
 * Owns the `?action=grant-access`, `?action=update-roles&userId=…` and
 * `?action=revoke-access&userId=…` params for its dialogs.
 *
 * With `invitations`, the team's pending invitations go on a second tab, each with the menu
 * `invitations.menu` gives it.
 */
export function Teams_TeamUsers_List({
    teamId,
    title,
    breadcrumbs,
    linkPeople = true,
    onSelfRevoked,
    addButton,
    invitations,
}: {
    teamId: TeamId;
    title: string;
    breadcrumbs?: SaratogaBreadcrumb[];
    /** Render names as links to org admin's user pages (default), or as plain text. */
    linkPeople?: boolean;
    /** Called after the signed-in user revokes their own grant, in place of closing the dialog. */
    onSelfRevoked?: () => void;
    /**
     * A button for the header in place of **Grant Access**, whose dialog the host owns (team
     * admin's **Add**, which also invites). The grant dialog is then never opened.
     */
    addButton?: ReactNode;
    invitations?: {
        records: OrganizationInvitationData[];
        menu: (invitation: OrganizationInvitationData) => ReactNode;
    };
}) {
    const organization = useOrganization();
    const currentUser = useCurrentUser();
    const { formatDateTime } = usePreferences();

    const [action, setAction] = useQueryState(
        "action",
        parseAsStringLiteral(["grant-access", "update-roles", "revoke-access"] as const),
    );
    const [userId, setUserId] = useQueryState("userId", parseAsString);

    const [{ data: team }, { data: grants }] = useSuspenseQueries({
        queries: [
            trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
            trpc.teamUsers.listTeamUsers.queryOptions({ organizationId: organization.id, teamId }),
        ],
    });

    const grantButtonRef = useRef<HTMLButtonElement>(null);
    // Always mounted, unlike the grant button (absent on an archived team or without
    // `member: ["update"]`), so the row dialogs' focus has somewhere to land.
    const titleRef = useRef<HTMLHeadingElement>(null);
    const activeGrant = grants.find((grant) => grant.userId === userId) ?? null;
    const revokeIsSelf = activeGrant != null && activeGrant.userId === currentUser?.id;

    function openRowAction(next: "update-roles" | "revoke-access", id: string) {
        void setUserId(id, { history: "push" });
        void setAction(next, { history: "push" });
    }
    function closeRowAction() {
        void setAction(null, { history: "replace" });
        void setUserId(null, { history: "replace" });
    }

    const users: Row[] = grants
        .toSorted((a, b) => a.user.name.localeCompare(b.user.name))
        .map((grant) => ({ id: grant.userId, grant }));
    // Newest first, as `listTeamInvitations` returns them.
    const pending: Row[] = (invitations?.records ?? []).map((invitation) => ({
        id: invitation.id,
        invitation,
    }));

    const invitationColumns = (columns: RangerColumn<Row>[]) =>
        invitations ? columns.map((column) => ({ ...column, tabs: ["invitations"] })) : [];

    return (
        <>
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <Saratoga.Title ref={titleRef} tabIndex={-1}>
                        {title}
                    </Saratoga.Title>
                    <Saratoga.Actions>
                        {addButton !== undefined
                            ? addButton
                            : team.status === "Active" && (
                                  <Protect permissions={{ member: ["update"] }}>
                                      <Button
                                          ref={grantButtonRef}
                                          variant="outline"
                                          onClick={() =>
                                              setAction("grant-access", { history: "push" })
                                          }
                                      >
                                          <ObjectIcons.Create />{" "}
                                          <span className="sr-only md:not-sr-only">
                                              Grant Access
                                          </span>
                                      </Button>
                                  </Protect>
                              )}
                    </Saratoga.Actions>
                </Saratoga.Header>

                <Ranger.List
                    id="team-users"
                    noun="users"
                    records={[...users, ...pending]}
                    // A user's row has a pencil and a revoke button.
                    rowActionIcons={2}
                    rowAction={({ grant, invitation }) =>
                        grant ? (
                            <Protect permissions={{ member: ["update"] }}>
                                <span className="flex">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Edit roles for ${grant.user.name}`}
                                        onClick={() => openRowAction("update-roles", grant.userId)}
                                    >
                                        <ObjectIcons.Edit />
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        aria-label={`Revoke access for ${grant.user.name}`}
                                        onClick={() => openRowAction("revoke-access", grant.userId)}
                                    >
                                        <ObjectIcons.Delete />
                                    </Button>
                                </span>
                            </Protect>
                        ) : (
                            invitation && invitations?.menu(invitation)
                        )
                    }
                    tabs={
                        invitations
                            ? [
                                  {
                                      value: "users",
                                      label: "Users",
                                      noun: "users",
                                      filter: (row) => !!row.grant,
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
                            cell: ({ grant }) =>
                                grant && (
                                    <span className="flex items-center gap-2">
                                        <span className="truncate">
                                            {linkPeople ? (
                                                <OrgUserLink user={grant.user} />
                                            ) : (
                                                grant.user.name
                                            )}
                                        </span>
                                        {grant.onRoster && (
                                            <Badge variant="secondary">Team member</Badge>
                                        )}
                                    </span>
                                ),
                            search: ({ grant }) => grant?.user.name,
                            width: 2,
                            tabs: ["users"],
                        },
                        {
                            id: "email",
                            header: "Email",
                            cell: ({ grant }) => grant?.user.email,
                            search: ({ grant }) => grant?.user.email,
                            stacked: true,
                            width: 3,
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

            <Teams_GrantTeamAccess_Dialog
                team={team}
                returnFocusRef={grantButtonRef}
                open={
                    addButton === undefined && action === "grant-access" && team.status === "Active"
                }
                onOpenChange={(open) =>
                    setAction(open ? "grant-access" : null, {
                        history: open ? "push" : "replace",
                    })
                }
            />
            {activeGrant && (
                <>
                    <OrganizationRoles_UpdateMemberRoles_Dialog
                        member={{
                            userId: activeGrant.userId,
                            name: activeGrant.user.name,
                            roles: activeGrant.roles,
                            isOwner: activeGrant.isOwner,
                        }}
                        returnFocusRef={titleRef}
                        open={action === "update-roles"}
                        onOpenChange={(open) => (open ? undefined : closeRowAction())}
                    />
                    <Teams_RevokeTeamAccess_Dialog
                        team={team}
                        grant={activeGrant}
                        returnFocusRef={titleRef}
                        isSelf={revokeIsSelf}
                        onRevoked={revokeIsSelf ? onSelfRevoked : undefined}
                        open={action === "revoke-access"}
                        onOpenChange={(open) => (open ? undefined : closeRowAction())}
                    />
                </>
            )}
        </>
    );
}
