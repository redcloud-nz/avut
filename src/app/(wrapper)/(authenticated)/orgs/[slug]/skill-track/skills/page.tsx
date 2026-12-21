/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/skills
 */

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillTrack_SkillsList } from "@/modules/skill-track/components/skills-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: `Skills ${TITLE_SEPARATOR} Skill Track`,
};

export default async function SkillTrack_Skills_Page(
    props: PageProps<"/orgs/[slug]/skill-track/skills">,
) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.skillPackageSubscriptions.listAssessableSkills.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <HydrateClient>
            <Std.Page>
                <SkillTrack_SkillsList />
            </Std.Page>
        </HydrateClient>
    );
}
