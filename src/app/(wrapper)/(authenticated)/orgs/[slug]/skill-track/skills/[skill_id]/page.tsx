/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/skills/[skill_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillId } from "@/lib/schemas/skill";
import { SkillTrack_Skill_Content } from "@/modules/skill-track/components/skill-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/skills/[skill_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, skill_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return {};
    const skillId = SkillId.parse(skill_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const skill = await fetchQuery(
        trpc.skillPackageSubscriptions.getSkill.queryOptions({
            organizationId: organization.id,
            skillId,
        }),
    );

    return { title: `${skill.name} ${TITLE_SEPARATOR} Skills` };
}

export default function SkillTrack_Skill_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={2} />}>
                <SkillLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillLoader({ params }: Pick<Props, "params">) {
    const { slug, skill_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const skillId = SkillId.parse(skill_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.skillPackageSubscriptions.getSkill.queryOptions({
            organizationId: organization.id,
            skillId,
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_Skill_Content skillId={skillId} />
        </HydrateClient>
    );
}
