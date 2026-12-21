/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/reports/matrix
 */

import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { syntheticChecksFlag } from "@/lib/flags";
import { route } from "@/lib/routes";
import { TeamId } from "@/lib/schemas/team";
import { SkillTrack_SkillMatrixReport } from "@/modules/skill-track/components/reports/skill-matrix-report";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/reports/matrix">;

export const instant = true;

export const metadata = {
    title: `Personnel × Skill Matrix Report`,
};

export default function SkillTrack_ReportsSkillMatrix_Page(props: Props) {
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
                <SkillMatrixLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillMatrixLoader({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);
    const { team } = await searchParams;
    // Flag evaluation reads the clock, which Cache Components rejects until the render is
    // marked request-time.
    await connection();
    const syntheticChecksEnabled = await syntheticChecksFlag();

    prefetch(trpc.teams.listTeams.queryOptions({ organizationId: organization.id }));

    // A malformed `?team=` isn't "whole org" — it's "nothing picked yet", so skip the
    // prefetch and let the client show the scope picker instead.
    if (team === "all") {
        prefetch(
            trpc.skillChecks.getCompetencyMatrix.queryOptions({
                organizationId: organization.id,
                teamId: undefined,
            }),
        );
    } else if (typeof team === "string") {
        const parsedTeamId = TeamId.schema.safeParse(team);
        if (parsedTeamId.success) {
            prefetch(
                trpc.skillChecks.getCompetencyMatrix.queryOptions({
                    organizationId: organization.id,
                    teamId: parsedTeamId.data,
                }),
            );
        }
    }

    return (
        <HydrateClient>
            <SkillTrack_SkillMatrixReport
                syntheticChecksEnabled={syntheticChecksEnabled}
                breadcrumbs={[
                    {
                        label: "Skills Reports",
                        href: route("/orgs/[slug]/skill-track/reports", { slug }),
                    },
                ]}
            />
        </HydrateClient>
    );
}
