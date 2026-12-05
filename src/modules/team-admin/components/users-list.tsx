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

import { TeamAdmin_AddToTeam_Dialog } from "./add-to-team";
import { TeamAdmin_Invitation_Menu } from "./invitation-menu";

// Module-level, so `useHasPermission`'s memo sees the same object each render.
const MEMBER_UPDATE: Permissions = { member: ["update"] };

/**
 * Team admin's Users page (`/teams/[slug]/admin/users`): who has access to this team's space.
 * Names are plain text, since org admin's user pages may be out of reach here.
 *
 * With `member: ["update"]`, the permission every team invitation procedure takes, the team's
 * pending invitations are on a second tab, and **Add** (in place of **Grant Access**) both grants
 * access and invites. Owns the `?action=add` param.
 */
export function TeamAdmin_Users_List() {
    const router = useRouter();
    const organization = useOrganization();
    const { id: teamId } = useTeam();
    const canAdd = useHasPermission(MEMBER_UPDATE);

    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["add"] as const));
    const addButtonRef = useRef<HTMLButtonElement>(null);

    const { data: team } = useSuspenseQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );
    const teamIsActive = team.status === "Active";

    // One query or none, as a suspense query can't be disabled.
    const invitationQueries = canAdd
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
            run: () => void setAction("add", { history: "push" }),
            enabled: canAdd && teamIsActive,
            name: "Add to team",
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
                addButton={
                    canAdd &&
                    teamIsActive && (
                        <Button
                            ref={addButtonRef}
                            variant="outline"
                            onClick={() => setAction("add", { history: "push" })}
                        >
                            <ObjectIcons.Create />{" "}
                            <span className="sr-only md:not-sr-only">Add</span>
                        </Button>
                    )
                }
                invitations={
                    canAdd
                        ? {
                              records: invitations,
                              menu: (invitation) => (
                                  <TeamAdmin_Invitation_Menu invitation={invitation} />
                              ),
                          }
                        : undefined
                }
            />

            <TeamAdmin_AddToTeam_Dialog
                team={team}
                returnFocusRef={addButtonRef}
                open={action === "add" && canAdd && teamIsActive}
                onOpenChange={(open) =>
                    setAction(open ? "add" : null, { history: open ? "push" : "replace" })
                }
            />
        </>
    );
}
