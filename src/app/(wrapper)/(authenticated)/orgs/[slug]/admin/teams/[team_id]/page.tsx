/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/teams/[team_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { TeamId } from "@/lib/schemas/team";
import { AdminModule_Team_Content } from "@/modules/org-admin/components/teams/team-content";
import { SkillTrack_Team_ActionsCard } from "@/modules/skill-track/components/team-actions-card";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/teams/[team_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, team_id } = await props.params;
    // A throw here surfaces as a bare React error in production; the loader gives the response.
    const parsed = TeamId.schema.safeParse(team_id);
    if (!parsed.success) return {};

    const organization = await getOrganizationBySlug(slug);
    const team = await fetchQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId: parsed.data }),
    );

    return {
        title: `${team.name} ${TITLE_SEPARATOR} Teams`,
    };
}

export default function AdminModule_Team_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={1} />}>
                    <TeamLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

/**
 * Loads what the page always shows: the team and its members. The Users section is gated
 * (`member: ["view"]`), so it loads in the browser (`AdminModule_Team_Content`).
 */
async function TeamLoader({ params }: Pick<Props, "params">) {
    const { slug, team_id } = await params;
    const parsed = TeamId.schema.safeParse(team_id);
    if (!parsed.success) notFound();
    const teamId = parsed.data;

    const organization = await getOrganizationBySlug(slug);
    await fetchQuery(trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }));
    prefetch(
        trpc.teams.listTeamMemberships.queryOptions({ organizationId: organization.id, teamId }),
    );

    return (
        <HydrateClient>
            <AdminModule_Team_Content
                teamId={teamId}
                actionCards={<SkillTrack_Team_ActionsCard teamId={teamId} />}
            />
        </HydrateClient>
    );
}
