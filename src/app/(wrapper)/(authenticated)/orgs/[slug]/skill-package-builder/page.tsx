/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-package-builder
 */

import { AVUTWordmark } from "@/components/art/avut-wordmark";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { SkillPackageBuilder_Packages_List } from "@/modules/skill-package-builder/components/packages-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export default async function SkillPackageBuilder_Index_Page(
    props: PageProps<`/orgs/[slug]/skill-package-builder`>,
) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.skillPackageBuilder.listPackages.queryOptions({ organizationId: organization.id }),
    );

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <div className="flex flex-col items-center my-4 gap-4">
                        <AVUTWordmark className="text-4xl" />
                        <div className="font-semibold">Skill Package Builder Module</div>
                    </div>
                    <SkillPackageBuilder_Packages_List organization={organization} />
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}
