/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 */
"use client";

import { parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { useId } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { TeamLink } from "@/components/entity-links/team-link";
import { ObjectIcons } from "@/components/icons";
import { Protect } from "@/components/protect";
import { D4HMemberStatusBadge } from "@/components/teams/d4h-member-status-badge";
import { Teams_RemoveTeamMember_Dialog } from "@/components/teams/remove-team-member";
import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import { type MenuActionProps } from "@/components/ui/menu-action";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { RecordCardMenu } from "@/components/ui/record-card-actions";
import { RecordStatusBadge } from "@/components/ui/status-badge";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { PersonRef } from "@/lib/schemas/person";
import { TeamRef } from "@/lib/schemas/team";
import { TeamMembershipData } from "@/lib/schemas/team-membership";
import { trpc } from "@/trpc/client";

const membershipActions = {
    action: parseAsStringLiteral(["add-membership", "remove-membership"] as const),
    /** The team to remove the person from, with `action=remove-membership`. */
    team: parseAsString,
};

/**
 * The person's team memberships, each a record card. Each card mounts its own Remove from team
 * dialog (`?action=remove-membership&team=…`), as only it knows the team. Add to team's dialog is in the person's menu. */
export function AdminModule_Person_TeamMemberships_Section({ person }: { person: PersonRef }) {
    const organization = useOrganization();
    const headingId = useId();

    const [, setParams] = useQueryStates(membershipActions);

    const { data: teamMemberships } = useSuspenseQuery(
        trpc.teams.listTeamMemberships.queryOptions({
            organizationId: organization.id,
            personId: person.id,
        }),
    );

    const memberships = teamMemberships.toSorted((a, b) => a.team.name.localeCompare(b.team.name));

    return (
        <section aria-labelledby={headingId} className="space-y-2">
            <div className="flex min-h-8 items-center justify-between gap-2 pl-1">
                <h2 id={headingId} className="text-base font-medium">
                    Team Memberships
                </h2>
                <Protect permissions={{ team: ["update"] }}>
                    <Button
                        variant="outline"
                        onClick={() =>
                            void setParams({ action: "add-membership" }, { history: "push" })
                        }
                    >
                        <ObjectIcons.Create /> Add to team
                    </Button>
                </Protect>
            </div>
            {memberships.length === 0 ? (
                <p className="text-muted-foreground pl-1 text-sm">Not a member of any team.</p>
            ) : (
                <div className="space-y-4">
                    {memberships.map((membership) => (
                        <TeamMembershipCard
                            key={membership.id}
                            membership={membership}
                            person={person}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

function TeamMembershipCard({
    membership,
    person,
}: {
    membership: TeamMembershipData & { team: TeamRef };
    person: PersonRef;
}) {
    const organization = useOrganization();
    const { team, d4h } = membership;

    const [params, setParams] = useQueryStates(membershipActions);
    const canDelete = useHasPermission({ team: ["delete"] });

    const actions: MenuActionProps[] = [];
    if (canDelete) {
        actions.push({
            verb: "delete",
            label: "Remove from team",
            icon: <ObjectIcons.Delete />,
            onSelect: () =>
                void setParams({ action: "remove-membership", team: team.id }, { history: "push" }),
            destructive: true,
        });
    }

    return (
        <>
            <RecordCard
                label="Membership"
                updatedAt={membership.updatedAt}
                action={
                    <RecordCardMenu
                        actions={actions}
                        category="Team membership"
                        label={`${team.name} membership actions`}
                    />
                }
            >
                <CardContent>
                    <DataList>
                        <RecordCardId label="Membership ID" id={membership.id} />
                        <DataItem>
                            <DataItemTitle>Team</DataItemTitle>
                            <DataItemValue>
                                <TeamLink team={team} />
                            </DataItemValue>
                        </DataItem>
                        {membership.status !== "Active" && (
                            <DataItem>
                                <DataItemTitle>Status</DataItemTitle>
                                <DataItemValue>
                                    <RecordStatusBadge status={membership.status} />
                                </DataItemValue>
                            </DataItem>
                        )}
                        {d4h && (
                            <>
                                <DataItem>
                                    <DataItemTitle>D4H Member ID</DataItemTitle>
                                    <DataItemValue>{d4h.d4hMemberId}</DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>D4H Status</DataItemTitle>
                                    <DataItemValue>
                                        <D4HMemberStatusBadge status={d4h.d4hStatus} />
                                    </DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>D4H Position</DataItemTitle>
                                    <DataItemValue>{d4h.d4hPosition || "—"}</DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>D4H Ref</DataItemTitle>
                                    <DataItemValue>{d4h.d4hRef || "—"}</DataItemValue>
                                </DataItem>
                            </>
                        )}
                    </DataList>
                </CardContent>
            </RecordCard>

            <Teams_RemoveTeamMember_Dialog
                organizationId={organization.id}
                team={team}
                person={person}
                open={params.action === "remove-membership" && params.team === team.id}
                onOpenChange={(open) =>
                    void setParams(open ? { action: "remove-membership", team: team.id } : null, {
                        history: open ? "push" : "replace",
                    })
                }
            />
        </>
    );
}
