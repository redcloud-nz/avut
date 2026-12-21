/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]
 */

import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { Team_Dashboard_Content } from "@/components/team/dashboard-content";
import { enabledInSettings, isModuleUsable } from "@/lib/module-flags";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { UserId } from "@/lib/schemas/user";
import { getPersonalD4HAccessTokenForUser } from "@/server/d4h-access-token";
import { resolveModuleFlags } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

type Props = PageProps<"/teams/[slug]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export default function Team_Index_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton breadcrumbs={0} />}>
                <TeamDashboardLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * Every card on the dashboard is gated, so each loads in the browser. The loader settles only
 * whether D4H's Tasks card shows, which needs the viewer's personal D4H token: `listOpenTasks`
 * throws without one.
 */
async function TeamDashboardLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise.
    const { organization, team, settings, roles, session } = await requireTeam(slug);

    let d4hTasks = false;
    if (
        team.d4h &&
        settings.integrations.d4h.enabled &&
        hasAnyRoleWithPermissions(roles, { d4hTask: ["view"] })
    ) {
        // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
        const moduleFlags = await resolveModuleFlags();
        if (isModuleUsable(moduleFlags, "d4h", enabledInSettings(settings))) {
            const userId = UserId.schema.parse(session.user.id);
            d4hTasks = (await getPersonalD4HAccessTokenForUser(organization.id, userId)) !== null;
        }
    }

    return <Team_Dashboard_Content d4hTasks={d4hTasks} />;
}
