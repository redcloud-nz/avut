/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/assessors
 */

import { Std } from "@/components/blocks/std";
import { SkillTrack_AssessorsList } from "@/modules/skill-track/components/assessors-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: "Assessors",
};

export default async function SkillTrack_Assessors_Page(
    props: PageProps<"/orgs/[slug]/skill-track/assessors">,
) {
    const { slug } = await props.params;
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
            <Std.Page>
                <SkillTrack_AssessorsList />
            </Std.Page>
        </HydrateClient>
    );
}
