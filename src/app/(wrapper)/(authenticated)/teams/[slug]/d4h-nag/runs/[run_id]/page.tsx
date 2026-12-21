/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag/runs/[run_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4HNag_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNagRunId } from "@/lib/schemas/d4h-nag";
import { D4HNag_Run_Content } from "@/modules/d4h-nag/components/run-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-nag/runs/[run_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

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

    const runId = D4HNagRunId.parse(run_id) ?? notFound();
    const run = await fetchQuery(
        trpc.d4hNag.getRun.queryOptions({ organizationId: organization.id, runId }),
    );
    // Another team's run: the page renders the 404.
    if (run.teamId !== teamId) return { title: MODULE_TITLE };

    // The team layout's title template adds the team's name.
    return { title: `${run.dryRun ? "Dry Run" : "Run"} ${TITLE_SEPARATOR} ${MODULE_TITLE}` };
}

/** One run of one of the team's reminder rules. */
export default function Team_D4HNag_Run_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={2} mainCards={1} secondaryCards={1} />
                }
            >
                <RunLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function RunLoader({ params }: Pick<Props, "params">) {
    const { slug, run_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-nag"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4HNag_NotLinked />;

    const runId = D4HNagRunId.parse(run_id) ?? notFound();

    // Lands in the request-scoped cache, so the content's `getRun` read is a hit.
    const run = await fetchQuery(
        trpc.d4hNag.getRun.queryOptions({ organizationId: organization.id, runId }),
    );
    // Another team's run isn't shown from this one.
    if (run.teamId !== team.id) notFound();

    return (
        <HydrateClient>
            <D4HNag_Run_Content runId={runId} />
        </HydrateClient>
    );
}
