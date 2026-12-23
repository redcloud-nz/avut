/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/assessors
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { SkillTrack_AssessorsList } from "@/modules/skill-track/components/assessors-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/assessors">;

export const instant = true;

export const metadata = {
    title: "Assessors",
};

export default function SkillTrack_Assessors_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Assessors" />}>
                <AssessorsLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AssessorsLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.organizations.listMembersForRoleGrant.queryOptions({
            organizationId: organization.id,
            role: "skills-assessor",
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_AssessorsList />
        </HydrateClient>
    );
}
