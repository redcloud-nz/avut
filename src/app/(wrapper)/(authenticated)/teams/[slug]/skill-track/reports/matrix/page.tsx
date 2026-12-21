/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track/reports/matrix
 */

import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { syntheticChecksFlag } from "@/lib/flags";
import { route } from "@/lib/routes";
import { SkillTrack_SkillMatrixReport } from "@/modules/skill-track/components/reports/skill-matrix-report";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/skill-track/reports/matrix">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export const metadata = {
    title: `Personnel × Skill Matrix Report`,
};

export default function Team_SkillTrack_ReportsSkillMatrix_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaList_Skeleton
                        title="Personnel × Skill Matrix Report"
                        breadcrumbs={1}
                        actions={1}
                    />
                }
            >
                <SkillMatrixLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillMatrixLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;
    // Flag evaluation reads the clock, which Cache Components rejects until the render is
    // marked request-time.
    await connection();
    const syntheticChecksEnabled = await syntheticChecksFlag();

    // Fixed to the team: no scope picker, so no `?team=` and no team list.
    prefetch(
        trpc.skillChecks.getCompetencyMatrix.queryOptions({
            organizationId: organization.id,
            teamId: team.id,
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_SkillMatrixReport
                syntheticChecksEnabled={syntheticChecksEnabled}
                team={{ id: team.id, name: team.name }}
                breadcrumbs={[
                    {
                        label: "Skills Reports",
                        href: route("/teams/[slug]/skill-track/reports", { slug }),
                    },
                ]}
            />
        </HydrateClient>
    );
}
