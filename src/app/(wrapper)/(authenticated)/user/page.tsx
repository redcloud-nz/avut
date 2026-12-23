/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user
 */

import { Suspense, type ReactNode } from "react";

import { Saratoga } from "@/components/blocks/saratoga";
import { Std } from "@/components/blocks/std";
import {
    ActivityStats_Card,
    ActivityStats_Skeleton,
} from "@/modules/user-dashboard/components/activity-stats";
import {
    Invitations_Card,
    Invitations_Skeleton,
} from "@/modules/user-dashboard/components/invitations";
import {
    OrgSelector_Card,
    OrgSelector_Skeleton,
} from "@/modules/user-dashboard/components/org-selector";
import {
    SignedInAs_Card,
    SignedInAs_Skeleton,
} from "@/modules/user-dashboard/components/signed-in-as";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: `Dashboard`,
};

export default function UserDashboard_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<UserDashboard_Skeleton />}>
                <UserDashboard_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** Loads the dashboard's cards. */
async function UserDashboard_Loader() {
    prefetch(trpc.user.listMemberships.queryOptions());
    prefetch(trpc.user.listTeamGrants.queryOptions());
    prefetch(trpc.user.listInvitations.queryOptions());
    prefetch(trpc.user.getActivityStats.queryOptions());

    return (
        <HydrateClient>
            <UserDashboard_Layout
                signedInAs={
                    <Suspense fallback={<SignedInAs_Skeleton />}>
                        <SignedInAs_Card />
                    </Suspense>
                }
                orgSelector={
                    <Suspense fallback={<OrgSelector_Skeleton />}>
                        <OrgSelector_Card />
                    </Suspense>
                }
                invitations={
                    <Suspense fallback={<Invitations_Skeleton />}>
                        <Invitations_Card />
                    </Suspense>
                }
                activityStats={
                    <Suspense fallback={<ActivityStats_Skeleton />}>
                        <ActivityStats_Card />
                    </Suspense>
                }
            />
        </HydrateClient>
    );
}

/** The loader's fallback: the page's own layout, with each card's skeleton in its place. */
function UserDashboard_Skeleton() {
    return (
        <UserDashboard_Layout
            signedInAs={<SignedInAs_Skeleton />}
            orgSelector={<OrgSelector_Skeleton />}
            invitations={<Invitations_Skeleton />}
            activityStats={<ActivityStats_Skeleton />}
        />
    );
}

function UserDashboard_Layout(props: {
    signedInAs: ReactNode;
    orgSelector: ReactNode;
    invitations: ReactNode;
    activityStats: ReactNode;
}) {
    return (
        // space-y-4 overrides Saratoga.Root's shared space-y-2 so the gap above and below the
        // Signed-in-as card matches the 16px gap used everywhere else on this page
        // (Saratoga.Column's space-y-4, Saratoga.Columns' gap-4).
        <Saratoga.Root className="space-y-4">
            <Saratoga.Header>
                <Saratoga.Title>User Dashboard</Saratoga.Title>
            </Saratoga.Header>
            {props.signedInAs}
            <Saratoga.Columns variant="1-1">
                <Saratoga.Column slot="main">
                    {props.orgSelector}
                    {props.invitations}
                </Saratoga.Column>
                <Saratoga.Column slot="secondary">{props.activityStats}</Saratoga.Column>
            </Saratoga.Columns>
        </Saratoga.Root>
    );
}
