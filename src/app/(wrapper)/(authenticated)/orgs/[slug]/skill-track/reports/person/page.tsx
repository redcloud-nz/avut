/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/reports/person
 */

import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { syntheticChecksFlag } from "@/lib/flags";
import { route } from "@/lib/routes";
import { PersonId } from "@/lib/schemas/person";
import { SkillTrack_PersonCompetencyReport } from "@/modules/skill-track/components/reports/person-competency-report";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/reports/person">;

export const instant = true;

export const metadata = {
    title: `Personnel Competency Report`,
};

export default function SkillTrack_ReportsPersonCompetency_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaList_Skeleton
                        title="Personnel Competency Report"
                        breadcrumbs={1}
                        actions={1}
                    />
                }
            >
                <PersonCompetencyLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function PersonCompetencyLoader({
    params,
    searchParams,
}: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);
    const { person, action } = await searchParams;
    // Flag evaluation reads the clock, which Cache Components rejects until the render is
    // marked request-time.
    await connection();
    const syntheticChecksEnabled = await syntheticChecksFlag();

    const parsedPersonId =
        typeof person === "string" ? PersonId.schema.safeParse(person) : undefined;

    // Only the scope dialog lists personnel, and it only fetches them once it's open. It opens on
    // arrival when no valid person is picked yet (`forceOpen`) or via `?action=select-scope`;
    // otherwise the list isn't needed until the user opens it, so don't pay for it here.
    if (!parsedPersonId?.success || action === "select-scope") {
        prefetch(trpc.personnel.listPersonnel.queryOptions({ organizationId: organization.id }));
    }

    // Only prefetch the competency matrix for a well-formed person id — an invalid `?person=`
    // falls back to the picker client-side, so fetching a matrix here is wasted work.
    if (parsedPersonId?.success) {
        prefetch(
            trpc.skillChecks.getCompetencyMatrix.queryOptions({
                organizationId: organization.id,
                personId: parsedPersonId.data,
            }),
        );
    }

    return (
        <HydrateClient>
            <SkillTrack_PersonCompetencyReport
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
