/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin/team
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamAdmin_Team_Content } from "@/modules/team-admin/components/team-content";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/admin/team">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Team" };

export default function TeamAdmin_Team_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton title="Team" breadcrumbs={0} />}>
                <TeamLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/** The Related section's Users tile is gated (`member: ["view"]`), so it loads in the browser. */
async function TeamLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. Read here for the ids.
    const { organization, team } = await requireTeam(slug);
    const ids = { organizationId: organization.id, teamId: team.id };

    prefetch(trpc.teams.getTeam.queryOptions(ids));
    prefetch(trpc.teams.listTeamMemberships.queryOptions(ids));

    return (
        <HydrateClient>
            <TeamAdmin_Team_Content />
        </HydrateClient>
    );
}
