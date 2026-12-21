/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track/sessions/[session_id]/by-person
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillCheckSessionId } from "@/lib/schemas/skill-check-session";
import { SkillTrack_SessionByPerson_Content } from "@/modules/skill-track/components/session-by-person-content";
import { prefetchSessionConfigDialog } from "@/modules/skill-track/lib/prefetch-session-config-dialog";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/skill-track/sessions/[session_id]/by-person">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, session_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const skillCheckSessionId = SkillCheckSessionId.parse(session_id) ?? notFound();
    const { organization } = await getTeamBySlug(slug);
    // Skill Track off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return {};

    const session = await fetchQuery(
        trpc.skillCheckSessions.getSession.queryOptions({
            organizationId: organization.id,
            skillCheckSessionId,
        }),
    );

    return { title: `${session.name || session.id} ${TITLE_SEPARATOR} By Person` };
}

export default function Team_SkillTrack_SessionByPerson_Page(props: Props) {
    // A plain `Std.Page`: the content renders its own full-height column when the session is
    // locked, so the empty state centres below the trail.
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaList_Skeleton title="Assess by Person" breadcrumbs={2} actions={1} />
                }
            >
                <SessionByPersonLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function SessionByPersonLoader({
    params,
    searchParams,
}: Pick<Props, "params" | "searchParams">) {
    const { slug, session_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;
    const { action } = await searchParams;
    const skillCheckSessionId = SkillCheckSessionId.parse(session_id) ?? notFound();

    await fetchQuery(
        trpc.skillCheckSessions.getSession.queryOptions({
            organizationId: organization.id,
            skillCheckSessionId,
        }),
    );
    prefetch(
        trpc.personnel.getPersonSelf.queryOptions({
            organizationId: organization.id,
        }),
    );
    prefetch(
        trpc.skillPackageSubscriptions.listAssessableSkills.queryOptions({
            organizationId: organization.id,
        }),
    );
    prefetch(
        trpc.skillChecks.listSkillChecks.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
            ownChecksOnly: true,
        }),
    );
    prefetch(
        trpc.skillCheckSessions.listSessionAssessees.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
            scope: "assigned",
        }),
    );
    prefetch(
        trpc.skillCheckSessions.listSessionSkills.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
            scope: "assigned",
        }),
    );
    // The Actions sheet's dialogs load their own lists once opened; prefetch only the one that
    // `?action=` opens on arrival.
    prefetchSessionConfigDialog({
        action,
        organizationId: organization.id,
        sessionId: skillCheckSessionId,
    });

    return (
        <HydrateClient>
            <SkillTrack_SessionByPerson_Content sessionId={skillCheckSessionId} />
        </HydrateClient>
    );
}
