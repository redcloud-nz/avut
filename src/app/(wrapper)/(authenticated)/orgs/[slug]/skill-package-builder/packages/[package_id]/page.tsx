/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/skill-package-builder/packages/[package_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillPackageId } from "@/lib/schemas/skill-package";
import { SkillPackageBuilder_Package_Content } from "@/modules/skill-package-builder/components/package-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/skill-package-builder/packages/[package_id]`>;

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

    return { title: `${skillPackage.name} ${TITLE_SEPARATOR} Skill Package Builder` };
}

export default function SkillPackageBuilder_Package_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={1} />}>
                    <PackageLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function PackageLoader({ params }: Pick<Props, "params">) {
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
            <SkillPackageBuilder_Package_Content skillPackageId={skillPackageId} />
        </HydrateClient>
    );
}
