/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin/members
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamAdmin_Members_List } from "@/modules/team-admin/components/members-list";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/admin/members">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Members" };

export default function TeamAdmin_Members_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Members" />}>
                <MembersLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function MembersLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. Read here for the ids; it guards
    // nothing, since both queries check `team: ["view"]` themselves.
    const { organization, team } = await requireTeam(slug);
    const ids = { organizationId: organization.id, teamId: team.id };

    prefetch(trpc.teams.getTeam.queryOptions(ids));
    prefetch(trpc.teams.listTeamMemberships.queryOptions(ids));

    return (
        <HydrateClient>
            <TeamAdmin_Members_List />
        </HydrateClient>
    );
}
