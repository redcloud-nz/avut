/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag/runs/[run_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNagRunId } from "@/lib/schemas/d4h-nag";
import { D4HNag_Run_Content } from "@/modules/d4h-nag/components/run-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-nag/runs/[run_id]">;

const MODULE_TITLE = "D4H Attendance Reminders";

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, run_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h, id: teamId } = await getTeamBySlug(slug);
    if (!d4h) return { title: MODULE_TITLE };

    // Module off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-nag"))) return { title: MODULE_TITLE };

    const runId = D4HNagRunId.schema.parse(run_id);
    const run = await fetchQuery(
        trpc.d4hNag.getRun.queryOptions({ organizationId: organization.id, runId }),
    );
    // Another team's run: the page renders the 404.
    if (run.teamId !== teamId) return { title: MODULE_TITLE };

    // The team layout's title template adds the team's name.
    return { title: `${run.dryRun ? "Dry Run" : "Run"} ${TITLE_SEPARATOR} ${MODULE_TITLE}` };
}

/** One run of one of the team's reminder rules. */
export default async function Team_D4HNag_Run_Page(props: Props) {
    const { slug, run_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-nag"))) return null;

    const runId = D4HNagRunId.schema.parse(run_id);

    // Lands in the request-scoped cache, so the content's `getRun` read is a hit.
    const run = await fetchQuery(
        trpc.d4hNag.getRun.queryOptions({ organizationId: organization.id, runId }),
    );
    // Another team's run isn't shown from this one.
    if (run.teamId !== team.id) notFound();

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HNag_Run_Content runId={runId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
