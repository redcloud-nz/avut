/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-package-builder
 */

import { Suspense } from "react";

import { AVUTWordmark } from "@/components/art/avut-wordmark";
import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { SkillPackageBuilder_Packages_List } from "@/modules/skill-package-builder/components/packages-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/skill-package-builder`>;

export const instant = true;

export default function SkillPackageBuilder_Index_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <div className="flex flex-col items-center my-4 gap-4">
                    <AVUTWordmark className="text-4xl" />
                    <div className="font-semibold">Skill Package Builder Module</div>
                </div>
                <Suspense fallback={<SaratogaList_Skeleton title="Skill Packages" actions={2} />}>
                    <PackagesLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function PackagesLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-package-builder"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.skillPackageBuilder.listPackages.queryOptions({ organizationId: organization.id }),
    );

    return (
        <HydrateClient>
            <SkillPackageBuilder_Packages_List organization={organization} />
        </HydrateClient>
    );
}
