/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/skill-package-builder/packages/[package_id]/contents
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillPackageId } from "@/lib/schemas/skill-package";
import { SkillPackageBuilder_PackageContents_Content } from "@/modules/skill-package-builder/components/package-contents-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/skill-package-builder/packages/[package_id]/contents`>;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, package_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return {};
    const skillPackageId = SkillPackageId.parse(package_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const skillPackage = await fetchQuery(
        trpc.skillPackageBuilder.getPackage.queryOptions({
            organizationId: organization.id,
            skillPackageId,
        }),
    );

    return { title: `${skillPackage.name} Contents ${TITLE_SEPARATOR} Skill Package Builder` };
}

export default function SkillPackageBuilder_PackageContents_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Package Contents" breadcrumbs={2} />}>
                <PackageContentsLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function PackageContentsLoader({ params }: Pick<Props, "params">) {
    const { slug, package_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return null;
    const skillPackageId = SkillPackageId.parse(package_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.skillPackageBuilder.getPackage.queryOptions({
            organizationId: organization.id,
            skillPackageId,
        }),
    );
    prefetch(
        trpc.skillPackageBuilder.listGroups.queryOptions({
            organizationId: organization.id,
            skillPackageId,
        }),
    );
    prefetch(
        trpc.skillPackageBuilder.listSkills.queryOptions({
            organizationId: organization.id,
            skillPackageId,
        }),
    );

    return (
        <HydrateClient>
            <SkillPackageBuilder_PackageContents_Content skillPackageId={skillPackageId} />
        </HydrateClient>
    );
}
