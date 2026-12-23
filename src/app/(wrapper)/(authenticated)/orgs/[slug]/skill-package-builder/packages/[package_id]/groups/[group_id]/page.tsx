/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/skill-package-builder/packages/[package_id]/groups/[group_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillGroupId } from "@/lib/schemas/skill-group";
import { SkillPackageBuilder_Group_Content } from "@/modules/skill-package-builder/components/group-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props =
    PageProps<`/orgs/[slug]/skill-package-builder/packages/[package_id]/groups/[group_id]`>;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, group_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return {};
    const skillGroupId = SkillGroupId.parse(group_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const skillGroup = await fetchQuery(
        trpc.skillPackageBuilder.getGroup.queryOptions({
            organizationId: organization.id,
            skillGroupId,
        }),
    );

    return { title: `${skillGroup.name} ${TITLE_SEPARATOR} Skill Package Builder` };
}

export default function SkillPackageBuilder_Group_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={3} mainCards={2} secondaryCards={0} />
                }
            >
                <GroupLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function GroupLoader({ params }: Pick<Props, "params">) {
    const { slug, group_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return null;
    const skillGroupId = SkillGroupId.parse(group_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.skillPackageBuilder.getGroup.queryOptions({
            organizationId: organization.id,
            skillGroupId,
        }),
    );

    return (
        <HydrateClient>
            <SkillPackageBuilder_Group_Content groupId={skillGroupId} />
        </HydrateClient>
    );
}
