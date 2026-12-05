/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/templates
 */

import { Metadata } from "next";

import { Saratoga } from "@/components/blocks/saratoga";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_TemplateList } from "@/modules/d4h-i3/components/templates/templates-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Templates ${TITLE_SEPARATOR} D4H I3` };

/** The organization's templates, read-only (a team-scope I3 module list, so no trail). */
export default async function Team_D4HI3_Templates_Page(
    props: PageProps<"/teams/[slug]/d4h-i3/templates">,
) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    prefetch(trpc.i3.listTemplates.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <Saratoga.Root>
                        <Saratoga.Header>
                            <Saratoga.Title>Templates</Saratoga.Title>
                        </Saratoga.Header>
                        <D4HI3Module_TemplateList />
                    </Saratoga.Root>
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}
