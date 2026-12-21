/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/sessions
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import SkillTrack_Sessions_List from "@/modules/skill-track/components/sessions-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/sessions">;

export const instant = true;

export const metadata = {
    title: `Skill Check Sessions ${TITLE_SEPARATOR} Skills Module`,
};

export default function SkillTrack_Sessions_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense
                    fallback={<SaratogaList_Skeleton title="Skill Check Sessions" actions={1} />}
                >
                    <SessionsLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function SessionsLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.skillCheckSessions.listSessions.queryOptions({ organizationId: organization.id }),
    );

    return (
        <HydrateClient>
            <SkillTrack_Sessions_List />
        </HydrateClient>
    );
}
