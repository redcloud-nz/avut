/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/sessions
 */

import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import SkillTrack_Sessions_List from "@/modules/skill-track/components/sessions-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: `Skill Check Sessions ${TITLE_SEPARATOR} Skills Module`,
};

export default async function SkillTrack_Sessions_Page(
    props: PageProps<"/orgs/[slug]/skill-track/sessions">,
) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.skillCheckSessions.listSessions.queryOptions({ organizationId: organization.id }),
    );

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.Page>
                    <SkillTrack_Sessions_List />
                </Std.Page>
            </DrilldownTransition>
        </HydrateClient>
    );
}
