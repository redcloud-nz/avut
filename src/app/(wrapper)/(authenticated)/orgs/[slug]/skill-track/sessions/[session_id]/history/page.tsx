/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/sessions/[session_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillCheckSessionId } from "@/lib/schemas/skill-check-session";
import { SkillTrack_SessionHistory_Content } from "@/modules/skill-track/components/session-history-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/sessions/[session_id]/history">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, session_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return {};
    const skillCheckSessionId = SkillCheckSessionId.parse(session_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const session = await fetchQuery(
        trpc.skillCheckSessions.getSession.queryOptions({
            organizationId: organization.id,
            skillCheckSessionId,
        }),
    );

    return {
        title: `${session.name || `Session ${session.id}`} History ${TITLE_SEPARATOR} Sessions`,
    };
}

export default function SkillTrack_SessionHistory_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Session History" breadcrumbs={2} />}>
                <SessionHistoryLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SessionHistoryLoader({ params }: Pick<Props, "params">) {
    const { slug, session_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const skillCheckSessionId = SkillCheckSessionId.parse(session_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.skillCheckSessions.getSession.queryOptions({
            organizationId: organization.id,
            skillCheckSessionId,
        }),
    );
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listObjectHistory.infiniteQueryOptions(
            {
                organizationId: organization.id,
                objectType: "SkillCheckSession",
                objectId: skillCheckSessionId,
            },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <SkillTrack_SessionHistory_Content sessionId={skillCheckSessionId} />
        </HydrateClient>
    );
}
