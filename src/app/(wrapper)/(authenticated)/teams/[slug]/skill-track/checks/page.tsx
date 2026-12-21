/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track/checks
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import SkillTrack_ChecksList from "@/modules/skill-track/components/checks-list";
import {
    checkSearchInput,
    loadCheckSearchParams,
} from "@/modules/skill-track/lib/check-search-params";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/skill-track/checks">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export const metadata = {
    title: "Skill Checks",
};

export default function Team_SkillTrack_Checks_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Skill Checks" actions={1} />}>
                <ChecksLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function ChecksLoader({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;
    const searchState = await loadCheckSearchParams(searchParams);

    prefetch(
        trpc.skillChecks.searchChecks.queryOptions(
            checkSearchInput(organization.id, searchState, team.id),
        ),
    );
    // What the filters (the Session and Assessee options) and the Session column (other teams'
    // names) read in team scope.
    prefetch(
        trpc.skillCheckSessions.listSessions.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    prefetch(
        trpc.teams.listTeamMemberships.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );
    prefetch(trpc.teams.listTeams.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <SkillTrack_ChecksList />
        </HydrateClient>
    );
}
