/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin/users
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { TeamAdmin_Users_List } from "@/modules/team-admin/components/users-list";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/admin/users">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Users" };

export default function TeamAdmin_Users_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Users" />}>
                <UsersLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * The invitations are gated (`member: ["update"]`) but prefetched behind the same check, unlike
 * most gated data: they're rows and tab counts in the one list, not a section that could load
 * on its own.
 */
async function UsersLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. Read here for the ids and roles; it
    // guards nothing, since `listTeamUsers` checks `member: ["view"]` itself.
    const { organization, team, roles } = await requireTeam(slug);
    const ids = { organizationId: organization.id, teamId: team.id };

    prefetch(trpc.teams.getTeam.queryOptions(ids));
    prefetch(trpc.teamUsers.listTeamUsers.queryOptions(ids));
    if (hasAnyRoleWithPermissions(roles, { member: ["update"] })) {
        prefetch(trpc.invitations.listTeamInvitations.queryOptions(ids));
    }

    return (
        <HydrateClient>
            <TeamAdmin_Users_List />
        </HydrateClient>
    );
}
