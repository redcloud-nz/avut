/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/audits
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_AuditList } from "@/modules/d4h-i3/components/audits/audit-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/audits">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Audits ${TITLE_SEPARATOR} D4H I3` };

/** The team's submitted audits. `i3Audits` checks the caller's org roles. */
export default function Team_D4HI3_AuditList_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Audits" actions={1} />}>
                <AuditListLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditListLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    prefetch(
        trpc.i3Audits.listAudits.queryOptions({ organizationId: organization.id, teamId: team.id }),
    );
    // Drafts are the list's default tab, shown only to those who can start an audit, so they're
    // rows of the one list: prefetched, not left to load in the browser.
    prefetch(
        trpc.i3Audits.listDrafts.queryOptions({ organizationId: organization.id, teamId: team.id }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_AuditList teamId={team.id} />
        </HydrateClient>
    );
}
