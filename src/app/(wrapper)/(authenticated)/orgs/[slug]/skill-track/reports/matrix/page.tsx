/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/reports/matrix
 */

import { connection } from "next/server";

import { Std } from "@/components/blocks/std";
import { syntheticChecksFlag } from "@/lib/flags";
import { route } from "@/lib/routes";
import { TeamId } from "@/lib/schemas/team";
import { SkillTrack_SkillMatrixReport } from "@/modules/skill-track/components/reports/skill-matrix-report";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: `Personnel × Skill Matrix Report`,
};

export default async function SkillTrack_ReportsSkillMatrix_Page(
    props: PageProps<"/orgs/[slug]/skill-track/reports/matrix">,
) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);
    const { team } = await props.searchParams;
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
            <Std.Page>
                <SkillTrack_SkillMatrixReport
                    syntheticChecksEnabled={syntheticChecksEnabled}
                    breadcrumbs={[
                        {
                            label: "Skills Reports",
                            href: route("/orgs/[slug]/skill-track/reports", { slug }),
                        },
                    ]}
                />
            </Std.Page>
        </HydrateClient>
    );
}
