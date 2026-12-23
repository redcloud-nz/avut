/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/skill-package-builder/packages/[package_id]/skills/[skill_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillId } from "@/lib/schemas/skill";
import { SkillPackageBuilder_SkillHistory_Content } from "@/modules/skill-package-builder/components/skill-history-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props =
    PageProps<`/orgs/[slug]/skill-package-builder/packages/[package_id]/skills/[skill_id]/history`>;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, skill_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return {};
    const skillId = SkillId.parse(skill_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const skill = await fetchQuery(
        trpc.skillPackageBuilder.getSkill.queryOptions({
            organizationId: organization.id,
            skillId,
        }),
    );

    return { title: `${skill.name} History ${TITLE_SEPARATOR} Skill Package Builder` };
}

export default function SkillPackageBuilder_SkillHistory_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Skill History" breadcrumbs={4} />}>
                <SkillHistoryLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillHistoryLoader({ params }: Pick<Props, "params">) {
    const { slug, skill_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return null;
    const skillId = SkillId.parse(skill_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.skillPackageBuilder.getSkill.queryOptions({
            organizationId: organization.id,
            skillId,
        }),
    );
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listObjectHistory.infiniteQueryOptions(
            {
                organizationId: organization.id,
                objectType: "Skill",
                objectId: skillId,
            },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <SkillPackageBuilder_SkillHistory_Content skillId={skillId} />
        </HydrateClient>
    );
}
