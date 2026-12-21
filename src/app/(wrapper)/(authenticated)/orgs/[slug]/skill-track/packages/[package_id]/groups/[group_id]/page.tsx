/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/packages/[package_id]/groups/[group_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillGroupId } from "@/lib/schemas/skill-group";
import { SkillPackageId } from "@/lib/schemas/skill-package";
import { SkillTrack_SkillGroup_Content } from "@/modules/skill-track/components/group-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/packages/[package_id]/groups/[group_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, package_id, group_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return {};
    const skillPackageId = SkillPackageId.parse(package_id) ?? notFound();
    const skillGroupId = SkillGroupId.parse(group_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const group = await fetchQuery(
        trpc.skillPackageSubscriptions.getGroup.queryOptions({
            organizationId: organization.id,
            skillPackageId,
            skillGroupId,
        }),
    );

    return { title: `${group.name} ${TITLE_SEPARATOR} ${group.skillPackage.name}` };
}

export default function SkillTrack_SkillGroup_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={2} mainCards={1} secondaryCards={0} />
                }
            >
                <SkillGroupLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SkillGroupLoader({ params }: Pick<Props, "params">) {
    const { slug, package_id, group_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const skillPackageId = SkillPackageId.parse(package_id) ?? notFound();
    const skillGroupId = SkillGroupId.parse(group_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.skillPackageSubscriptions.getGroup.queryOptions({
            organizationId: organization.id,
            skillPackageId,
            skillGroupId,
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_SkillGroup_Content
                skillPackageId={skillPackageId}
                skillGroupId={skillGroupId}
            />
        </HydrateClient>
    );
}
