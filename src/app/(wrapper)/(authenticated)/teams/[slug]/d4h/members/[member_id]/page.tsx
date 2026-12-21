/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h/members/[member_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TRPCError } from "@trpc/server";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HModule_Member_Content } from "@/modules/d4h/components/members/member-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h/members/[member_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

function parseId(value: string) {
    const id = Number(value);
    if (!Number.isInteger(id)) notFound();
    return id;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, member_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h } = await getTeamBySlug(slug);
    if (!d4h) return {};

    // D4H off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h"))) {
        return { title: `Member ${TITLE_SEPARATOR} D4H` };
    }

    const memberId = parseId(member_id);

    try {
        const members = await fetchQuery(
            trpc.d4hApi.listTeamMembers.queryOptions({
                organizationId: organization.id,
                teamId: d4h.d4hTeamId,
            }),
        );
        const member = members.find((m) => m.id === memberId);
        // The team layout's title template adds the team's name.
        return { title: `${member?.name ?? "Member"} ${TITLE_SEPARATOR} D4H` };
    } catch (error) {
        // No D4H token: keep a usable title, and let the page's error boundary explain.
        if (error instanceof TRPCError && error.code === "PRECONDITION_FAILED") {
            return { title: `Member ${TITLE_SEPARATOR} D4H` };
        }
        throw error;
    }
}

/** A member of the team's linked D4H team: their details and the equipment they hold. */
export default function Team_D4H_Member_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={1} mainCards={1} secondaryCards={0} />
                }
            >
                <MemberLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function MemberLoader({ params }: Pick<Props, "params">) {
    const { slug, member_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const teamId = team.d4h.d4hTeamId;
    const memberId = parseId(member_id);

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listTeamMembers.queryOptions({ organizationId: organization.id, teamId }));
    prefetch(
        trpc.d4hApi.listMemberEquipment.queryOptions({
            organizationId: organization.id,
            teamId,
            memberId,
        }),
    );
    // The Open in D4H button's URL, so it renders with the page.
    prefetch(
        trpc.d4hApi.getD4HWebUrl.queryOptions({
            organizationId: organization.id,
            record: "member",
            id: memberId,
            teamId,
        }),
    );

    return (
        <HydrateClient>
            <D4HModule_Member_Content teamId={teamId} memberId={memberId} />
        </HydrateClient>
    );
}
