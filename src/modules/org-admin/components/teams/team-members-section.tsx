/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useId } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { ObjectIcons } from "@/components/icons";
import { Protect } from "@/components/protect";
import { D4HMemberStatusBadge } from "@/components/teams/d4h-member-status-badge";
import { Button } from "@/components/ui/button";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { TeamData } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

/**
 * The team's members, by Active and Archived membership, each opening the person's page (which shows the membership). Add
 * person's dialog is in the team's menu.
 */
export function AdminModule_Team_Members_Section({ team }: { team: TeamData }) {
    const organization = useOrganization();
    const headingId = useId();

    const [, setAction] = useQueryState(
        "action",
        parseAsStringLiteral(["add-membership"] as const),
    );

    const { data: memberships } = useSuspenseQuery(
        trpc.teams.listTeamMemberships.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <section aria-labelledby={headingId} className="space-y-2 pt-2">
            <div className="flex min-h-8 items-center justify-between gap-2 pl-1">
                <h2 id={headingId} className="text-base font-medium">
                    Members
                </h2>
                {team.status === "Active" && (
                    <Protect permissions={{ team: ["update"] }}>
                        <Button
                            variant="outline"
                            onClick={() => void setAction("add-membership", { history: "push" })}
                        >
                            <ObjectIcons.Create /> Add person
                        </Button>
                    </Protect>
                )}
            </div>
            <Ranger.List
                id="team-members"
                noun="members"
                // Archiving or binning a person leaves their memberships alone: they're left out here.
                records={memberships
                    .filter((membership) => membership.person.status === "Active")
                    .toSorted((a, b) => a.person.name.localeCompare(b.person.name))}
                tabs={[
                    {
                        value: "active",
                        label: "Active",
                        noun: "active members",
                        filter: (membership) => membership.status === "Active",
                    },
                    {
                        value: "archived",
                        label: "Archived",
                        noun: "archived memberships",
                        filter: (membership) => membership.status === "Archived",
                    },
                ]}
                rowLink={(membership) => ({
                    href: route("/orgs/[slug]/admin/personnel/[person_id]", {
                        slug: organization.slug,
                        person_id: membership.personId,
                    }),
                    sharedName: `person-name-${membership.personId}`,
                })}
                columns={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (membership) => membership.person.name,
                        search: (membership) => membership.person.name,
                        width: 3,
                    },
                    ...(team.d4h
                        ? [
                              {
                                  id: "d4hPosition",
                                  header: "D4H Position",
                                  cell: (membership: (typeof memberships)[number]) =>
                                      membership.d4h?.d4hPosition || "—",
                                  width: 2,
                              },
                              {
                                  id: "d4hStatus",
                                  header: "D4H Status",
                                  cell: (membership: (typeof memberships)[number]) =>
                                      membership.d4h ? (
                                          <D4HMemberStatusBadge status={membership.d4h.d4hStatus} />
                                      ) : (
                                          "—"
                                      ),
                                  stacked: true,
                                  width: 2,
                              },
                          ]
                        : [
                              {
                                  id: "email",
                                  header: "Email",
                                  cell: (membership: (typeof memberships)[number]) =>
                                      membership.person.email,
                                  stacked: true,
                                  width: 3,
                              },
                          ]),
                ]}
            />
        </section>
    );
}
