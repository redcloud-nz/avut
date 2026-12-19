/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import type { Route } from "next";
import { Suspense, useRef, type ReactNode } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { SectionSkeleton } from "@/components/blocks/saratoga-skeleton";
import { ClientOnly } from "@/components/client-only";
import { SharedName } from "@/components/drilldown-transition";
import { Protect } from "@/components/protect";
import { Teams_D4HCard, Teams_D4HLink_ActionsCard } from "@/components/teams/d4h-link-card";
import { Teams_Details_Card } from "@/components/teams/team-details-card";
import { RecordStatusBadge } from "@/components/ui/status-badge";
import { useBackHotkey } from "@/hooks/use-back-hotkey";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

import { AdminModule_Team_Members_Section } from "./team-members-section";
import { AdminModule_Team_Menu } from "./team-menu";
import { AdminModule_Team_Users_Section } from "./team-users-section";

export function AdminModule_Team_Content({
    teamId,
    actionCards,
}: {
    teamId: TeamId;
    /** Other modules' action cards for this team, below the page's own. */
    actionCards?: ReactNode;
}) {
    const organization = useOrganization();

    const { data: team } = useSuspenseQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );

    // Back to the tab this team is listed on.
    const listRoute = route("/orgs/[slug]/admin/teams", { slug: organization.slug });
    const listHref = (
        team.status === "Archived" ? `${listRoute}?tab=archived` : listRoute
    ) as Route;
    useBackHotkey(listHref, "Teams");

    // The Team card's pencil: where the D4H dialogs return focus once their button is gone.
    const editButtonRef = useRef<HTMLButtonElement>(null);

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                drillUp
                items={[
                    {
                        label: "Teams",
                        href: listHref,
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title badges={<RecordStatusBadge status={team.status} />}>
                    <SharedName name={`team-name-${team.id}`}>{team.name}</SharedName>
                </Saratoga.Title>
            </Saratoga.Header>

            {/* Every card in the secondary column can be absent: full width then. */}
            <Saratoga.Columns className="has-[>[data-slot=secondary]:empty]:grid-cols-1">
                <Saratoga.Column slot="main">
                    <Teams_Details_Card
                        team={team}
                        historyHref={route("/orgs/[slug]/admin/teams/[team_id]/history", {
                            slug: organization.slug,
                            team_id: team.id,
                        })}
                        triggerRef={editButtonRef}
                        menu={<AdminModule_Team_Menu team={team} />}
                    />

                    <Teams_D4HCard team={team} returnFocusRef={editButtonRef} />
                </Saratoga.Column>

                <Saratoga.Column slot="secondary" className="empty:hidden">
                    <Teams_D4HLink_ActionsCard team={team} />
                    {actionCards}
                </Saratoga.Column>
            </Saratoga.Columns>

            <AdminModule_Team_Members_Section team={team} />
            <Protect permissions={{ member: ["view"] }}>
                {/* Gated, so the loader doesn't prefetch it: it loads in the browser. */}
                <ClientOnly fallback={<SectionSkeleton title="Users" />}>
                    <Suspense fallback={<SectionSkeleton title="Users" />}>
                        <AdminModule_Team_Users_Section team={team} />
                    </Suspense>
                </ClientOnly>
            </Protect>
        </Saratoga.Root>
    );
}
