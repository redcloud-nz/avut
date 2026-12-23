/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/reports/skill
 */

import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { syntheticChecksFlag } from "@/lib/flags";
import { route } from "@/lib/routes";
import { SkillId } from "@/lib/schemas/skill";
import { TeamId } from "@/lib/schemas/team";
import { SkillTrack_SkillCoverageReport } from "@/modules/skill-track/components/reports/skill-coverage-report";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/reports/skill">;

export const instant = true;

export const metadata = {
    title: `Skill Coverage Report`,
};

export default function SkillTrack_ReportsSkillCoverage_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaList_Skeleton
                        title="Skill Coverage Report"
                        breadcrumbs={1}
                        actions={1}
                    />
                }
            >
                <SkillCoverageLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillCoverageLoader({
    params,
    searchParams,
}: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);
    const { skill, team, action } = await searchParams;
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
            <SkillTrack_SkillCoverageReport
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
