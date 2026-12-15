/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useRef } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { Teams_D4HCard, Teams_D4HLink_ActionsCard } from "@/components/teams/d4h-link-card";
import { Teams_Details_Card } from "@/components/teams/team-details-card";
import { Teams_Related_Section } from "@/components/teams/team-related-section";
import { useOrganization } from "@/hooks/use-organization";
import { useTeam, useTeamSlug } from "@/hooks/use-team";
import { route } from "@/lib/routes";
import type { TeamData } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

/**
 * Team Admin's Team page (`/teams/[slug]/admin/team`): the team's details and D4H link, with Related
 * tiles for its members and users, written through the org procedures with the team's ids.
 *
 * The team is read through `teams.getTeam`, so the mutation effects refresh this page. The team
 * layout's snapshot (`useTeam()`, the sidebar and the window title) only updates on
 * `router.refresh()`, which the handlers below call after a write that changes the team.
 */
export function TeamAdmin_Team_Content() {
    const router = useRouter();
    const organization = useOrganization();
    const teamSlug = useTeamSlug();
    const { id: teamId } = useTeam();

    const [, setAction] = useQueryState("action", parseAsStringLiteral(["update"] as const));

    // The Team card's pencil: where the D4H dialogs return focus once their button is gone.
    const editButtonRef = useRef<HTMLButtonElement>(null);

    const { data: team } = useSuspenseQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );

    async function handleUpdated(updated: TeamData) {
        if (updated.slug && updated.slug !== teamSlug) {
            // Navigating drops `?action=update`, so there's no param to clear first. The replace
            // swaps only the dialog's `?action=update` entry: Back still reaches the old slug's
            // Team page URL, now a not-found. That extra entry is accepted.
            router.replace(route("/teams/[slug]/admin/team", { slug: updated.slug }));
            return;
        }
        // Await the param clear before refreshing: a refresh that lands first would render
        // with `?action=update` still in the URL and reopen the dialog.
        await setAction(null, { history: "replace" });
        router.refresh();
    }

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Team</Saratoga.Title>
            </Saratoga.Header>

            <Saratoga.Columns>
                <Saratoga.Column slot="main">
                    <Teams_Details_Card
                        team={team}
                        requireSlug
                        onUpdated={(updated) => void handleUpdated(updated)}
                        triggerRef={editButtonRef}
                    />

                    <Teams_D4HCard
                        team={team}
                        onChanged={() => router.refresh()}
                        returnFocusRef={editButtonRef}
                    />
                </Saratoga.Column>

                <Saratoga.Column slot="secondary">
                    <Teams_D4HLink_ActionsCard team={team} />
                    <Teams_Related_Section
                        teamId={team.id}
                        membersHref={route("/teams/[slug]/admin/members", { slug: teamSlug })}
                        usersHref={route("/teams/[slug]/admin/users", { slug: teamSlug })}
                    />
                </Saratoga.Column>
            </Saratoga.Columns>
        </Saratoga.Root>
    );
}
