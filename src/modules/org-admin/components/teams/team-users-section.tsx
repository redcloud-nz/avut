/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useId, useRef } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { ObjectIcons } from "@/components/icons";
import { Teams_GrantTeamAccess_Dialog } from "@/components/teams/grant-team-access";
import { Teams_RevokeTeamAccess_Dialog } from "@/components/teams/revoke-team-access";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { TeamData } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

/**
 * The users with access to the team, each opening the user's page, with **Grant access** and a
 * Revoke on each row. Render it only for a viewer with `member: ["view"]`, which its query needs.
 */
export function AdminModule_Team_Users_Section({ team }: { team: TeamData }) {
    const organization = useOrganization();
    const currentUser = useCurrentUser();
    const canUpdate = useHasPermission({ member: ["update"] });

    const headingId = useId();
    // Where focus goes after a revoke, since the row's button is gone by then.
    const headingRef = useRef<HTMLHeadingElement>(null);

    const [params, setParams] = useQueryStates({
        action: parseAsStringLiteral(["grant-access", "revoke-access"] as const),
        userId: parseAsString,
    });

    const { data: grants } = useSuspenseQuery(
        trpc.teamUsers.listTeamUsers.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    const revokeGrant = grants.find((grant) => grant.userId === params.userId);

    return (
        <section aria-labelledby={headingId} className="space-y-2 pt-2">
            <div className="flex min-h-8 items-center justify-between gap-2 pl-1">
                <h2
                    id={headingId}
                    ref={headingRef}
                    tabIndex={-1}
                    className="text-base font-medium outline-none"
                >
                    Users
                </h2>
                {team.status === "Active" && canUpdate && (
                    <Button
                        variant="outline"
                        onClick={() =>
                            void setParams({ action: "grant-access" }, { history: "push" })
                        }
                    >
                        <ObjectIcons.Create /> Grant access
                    </Button>
                )}
            </div>

            {/* No `search`: the members list above has the page's search box and its hotkey. */}
            <Ranger.List
                id="team-users"
                noun="users"
                emptyMessage="No users have access to this team"
                records={grants.toSorted((a, b) => a.user.name.localeCompare(b.user.name))}
                rowLink={(grant) => ({
                    href: route("/orgs/[slug]/admin/users/[user_id]", {
                        slug: organization.slug,
                        user_id: grant.userId,
                    }),
                    sharedName: `user-name-${grant.userId}`,
                })}
                columns={[
                    { id: "name", header: "Name", cell: (grant) => grant.user.name, width: 3 },
                    {
                        id: "email",
                        header: "Email",
                        cell: (grant) => grant.user.email,
                        stacked: true,
                        width: 3,
                    },
                    ...(canUpdate
                        ? [
                              {
                                  id: "access",
                                  header: "Access",
                                  cell: (grant: (typeof grants)[number]) => (
                                      <Button
                                          variant="link"
                                          className="h-auto p-0"
                                          aria-label={`Revoke access for ${grant.user.name}`}
                                          onClick={() =>
                                              void setParams(
                                                  { action: "revoke-access", userId: grant.userId },
                                                  { history: "push" },
                                              )
                                          }
                                      >
                                          Revoke
                                      </Button>
                                  ),
                                  pinned: true,
                              },
                          ]
                        : []),
                ]}
            />

            <Teams_GrantTeamAccess_Dialog
                team={team}
                open={params.action === "grant-access" && team.status === "Active"}
                onOpenChange={(open) =>
                    void setParams(
                        { action: open ? "grant-access" : null },
                        { history: open ? "push" : "replace" },
                    )
                }
            />
            {revokeGrant && (
                <Teams_RevokeTeamAccess_Dialog
                    team={team}
                    grant={revokeGrant}
                    returnFocusRef={headingRef}
                    isSelf={revokeGrant.userId === currentUser?.id}
                    open={params.action === "revoke-access"}
                    onOpenChange={(open) => {
                        if (!open) void setParams(null, { history: "replace" });
                    }}
                />
            )}
        </section>
    );
}
