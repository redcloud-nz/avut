/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useRef } from "react";

import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";

import { ObjectIcons } from "@/components/icons";
import { Teams_TeamUsers_List } from "@/components/teams/team-users-list";
import { Button } from "@/components/ui/button";
import { useActionHotkeys } from "@/hooks/use-action-hotkeys";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { useTeam } from "@/hooks/use-team";
import type { Permissions } from "@/lib/permissions";
import { trpc } from "@/trpc/client";

import { TeamAdmin_Invitation_Menu } from "./invitation-menu";
import { TeamAdmin_InviteToTeam_Dialog } from "./invite-to-team";

// Module-level, so `useHasPermission`'s memo sees the same object each render.
const MEMBER_UPDATE: Permissions = { member: ["update"] };

/**
 * Team admin's Users page (`/teams/[slug]/admin/users`): who has access to this team's space.
 * Names are plain text, since org admin's user pages may be out of reach here.
 *
 * With `member: ["update"]`, the permission every team invitation procedure takes, the team's
 * pending invitations are on a second tab, and **Invite** is beside **Grant Access**. Owns the
 * `?action=invite` param.
 */
export function TeamAdmin_Users_List() {
    const router = useRouter();
    const organization = useOrganization();
    const { id: teamId } = useTeam();
    const canInvite = useHasPermission(MEMBER_UPDATE);

    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["invite"] as const));
    const inviteButtonRef = useRef<HTMLButtonElement>(null);

    const { data: team } = useSuspenseQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );
    const teamIsActive = team.status === "Active";

    // One query or none, as a suspense query can't be disabled.
    const invitationQueries = canInvite
        ? [
              trpc.invitations.listTeamInvitations.queryOptions({
                  organizationId: organization.id,
                  teamId,
              }),
          ]
        : [];
    const invitations = useSuspenseQueries({ queries: invitationQueries }).flatMap(
        (query) => query.data,
    );

    useActionHotkeys([
        {
            verb: "create",
            run: () => void setAction("invite", { history: "push" }),
            enabled: canInvite && teamIsActive,
            name: "Invite",
            category: "Users",
        },
    ]);

    return (
        <>
            <Teams_TeamUsers_List
                teamId={teamId}
                title="Users"
                linkPeople={false}
                // Replaces only the dialog's `?action=` entry, so Back still reaches this (now
                // not-found) page. Accepted.
                onSelfRevoked={() => router.replace("/user")}
                actions={
                    canInvite &&
                    teamIsActive && (
                        <Button
                            ref={inviteButtonRef}
                            variant="outline"
                            onClick={() => setAction("invite", { history: "push" })}
                        >
                            <ObjectIcons.Create />{" "}
                            <span className="sr-only md:not-sr-only">Invite</span>
                        </Button>
                    )
                }
                invitations={
                    canInvite
                        ? {
                              records: invitations,
                              menu: (invitation) => (
                                  <TeamAdmin_Invitation_Menu invitation={invitation} />
                              ),
                          }
                        : undefined
                }
            />

            <TeamAdmin_InviteToTeam_Dialog
                team={team}
                returnFocusRef={inviteButtonRef}
                open={action === "invite" && canInvite && teamIsActive}
                onOpenChange={(open) =>
                    setAction(open ? "invite" : null, { history: open ? "push" : "replace" })
                }
            />
        </>
    );
}
