/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track/packages/[package_id]/groups/[group_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillGroupId } from "@/lib/schemas/skill-group";
import { SkillPackageId } from "@/lib/schemas/skill-package";
import { SkillTrack_SkillGroup_Content } from "@/modules/skill-track/components/group-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/skill-track/packages/[package_id]/groups/[group_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, package_id, group_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const skillPackageId = SkillPackageId.parse(package_id) ?? notFound();
    const skillGroupId = SkillGroupId.parse(group_id) ?? notFound();
    const { organization } = await getTeamBySlug(slug);
    // Skill Track off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return {};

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
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;
    const skillPackageId = SkillPackageId.parse(package_id) ?? notFound();
    const skillGroupId = SkillGroupId.parse(group_id) ?? notFound();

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
