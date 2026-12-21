/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/sessions/[session_id]/review
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { SkillCheckSessionId } from "@/lib/schemas/skill-check-session";
import { SkillTrack_SessionReview_Content } from "@/modules/skill-track/components/session-review-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/sessions/[session_id]/review">;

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

    return { title: `${session.name || session.id} ${TITLE_SEPARATOR} Review` };
}

export default function SkillTrack_SessionReview_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={<SaratogaList_Skeleton title="Review" breadcrumbs={2} actions={1} />}
            >
                <SessionReviewLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * Loads everything the review shows. Nothing on it is gated data: the coverage cards and the
 * summary are worked out from these lists, and `<Protect>` only hides the Approve and Reopen
 * controls.
 */
async function SessionReviewLoader({ params }: Pick<Props, "params">) {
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
    prefetch(
        trpc.skillCheckSessions.listSessionAssessees.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
            scope: "all",
        }),
    );
    prefetch(
        trpc.skillCheckSessions.listSessionAssessors.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
            scope: "all",
        }),
    );
    prefetch(
        trpc.skillCheckSessions.listSessionSkills.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
            scope: "all",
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
    prefetch(
        trpc.skillChecks.listSkillChecks.queryOptions({
            organizationId: organization.id,
            sessionId: skillCheckSessionId,
        }),
    );

    return (
        <HydrateClient>
            <SkillTrack_SessionReview_Content sessionId={skillCheckSessionId} />
        </HydrateClient>
    );
}
