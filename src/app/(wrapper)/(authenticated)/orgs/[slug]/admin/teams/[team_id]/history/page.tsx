/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/teams/[team_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { TeamId } from "@/lib/schemas/team";
import { AdminModule_TeamHistory_Content } from "@/modules/org-admin/components/teams/team-history-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/admin/teams/[team_id]/history`>;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, team_id } = await props.params;
    const teamId = TeamId.parse(team_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const team = await fetchQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );

    return {
        title: `${team.name} History ${TITLE_SEPARATOR} Teams`,
    };
}

export default function AdminModule_TeamHistory_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Team History" breadcrumbs={2} />}>
                <TeamHistoryLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function TeamHistoryLoader({ params }: Pick<Props, "params">) {
    const { slug, team_id } = await params;
    const teamId = TeamId.parse(team_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }));
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listObjectHistory.infiniteQueryOptions(
            { organizationId: organization.id, objectType: "Team", objectId: teamId },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <AdminModule_TeamHistory_Content teamId={teamId} />
        </HydrateClient>
    );
}
