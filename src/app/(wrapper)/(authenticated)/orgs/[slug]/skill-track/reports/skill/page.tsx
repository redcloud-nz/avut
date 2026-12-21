/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/reports/skill
 */

import { connection } from "next/server";

import { Std } from "@/components/blocks/std";
import { syntheticChecksFlag } from "@/lib/flags";
import { route } from "@/lib/routes";
import { SkillId } from "@/lib/schemas/skill";
import { TeamId } from "@/lib/schemas/team";
import { SkillTrack_SkillCoverageReport } from "@/modules/skill-track/components/reports/skill-coverage-report";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: `Skill Coverage Report`,
};

export default async function SkillTrack_ReportsSkillCoverage_Page(
    props: PageProps<"/orgs/[slug]/skill-track/reports/skill">,
) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);
    const { skill, team, action } = await props.searchParams;
    // Flag evaluation reads the clock, which Cache Components rejects until the render is
    // marked request-time.
    await connection();
    const syntheticChecksEnabled = await syntheticChecksFlag();

    // The loaded report reads the team list itself; the scope dialog reads it too.
    prefetch(trpc.teams.listTeams.queryOptions({ organizationId: organization.id }));

    const parsedSkillId = typeof skill === "string" ? SkillId.schema.safeParse(skill) : undefined;

    // The scope dialog lists assessable skills, but only fetches them once it's open. It opens
    // on arrival when no valid skill is picked yet (`forceOpen`) or via `?action=select-scope`;
    // otherwise the list isn't needed until the user opens it, so don't pay for it here.
    if (!parsedSkillId?.success || action === "select-scope") {
        prefetch(
            trpc.skillPackageSubscriptions.listAssessableSkills.queryOptions({
                organizationId: organization.id,
            }),
        );
    }

    if (parsedSkillId?.success) {
        const parsedTeamId = typeof team === "string" ? TeamId.schema.safeParse(team) : undefined;
        prefetch(
            trpc.skillChecks.getCompetencyMatrix.queryOptions({
                organizationId: organization.id,
                skillId: parsedSkillId.data,
                teamId: parsedTeamId && parsedTeamId.success ? parsedTeamId.data : undefined,
            }),
        );
    }

    return (
        <HydrateClient>
            <Std.Page>
                <SkillTrack_SkillCoverageReport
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
