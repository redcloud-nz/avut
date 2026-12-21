/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /teams/[slug]/skill-track/packages
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillTrack_Packages_List } from "@/modules/skill-track/components/packages-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/skill-track/packages">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export const metadata = {
    title: `Packages ${TITLE_SEPARATOR} Skill Track`,
};

export default function SkillTrack_Packages_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="Packages" />}>
                    <PackagesLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function PackagesLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;

    prefetch(
        trpc.skillPackageSubscriptions.listPackages.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_Packages_List />
        </HydrateClient>
    );
}
