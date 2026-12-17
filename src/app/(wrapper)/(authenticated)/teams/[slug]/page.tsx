/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]
 */

import { Std } from "@/components/blocks/std";
import { Team_Dashboard_Content } from "@/components/team/dashboard-content";
import { enabledInSettings, isModuleUsable } from "@/lib/module-flags";
import { hasAnyRoleWithPermissions, Permissions } from "@/lib/permissions";
import { UserId } from "@/lib/schemas/user";
import { getPersonalD4HAccessTokenForUser } from "@/server/d4h-access-token";
import { resolveModuleFlags } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export default async function Team_Index_Page(props: PageProps<"/teams/[slug]">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids, roles and
    // settings; it guards nothing, since each stat's procedure checks its own permission.
    const { organization, team, settings, roles, session } = await requireTeam(slug);
    const organizationId = organization.id;
    const ids = { organizationId, teamId: team.id };

    // Prefetch exactly what the stat cards will read, each gated on the same permission as its
    // card's `<Protect>`, so a card the viewer can't see doesn't cost a query (or fail FORBIDDEN).
    const can = (permissions: Permissions) => hasAnyRoleWithPermissions(roles, permissions);

    if (can({ team: ["view"] })) prefetch(trpc.teams.listTeamMemberships.queryOptions(ids));
    if (can({ member: ["view"] })) prefetch(trpc.teamUsers.listTeamUsers.queryOptions(ids));
    if (can({ member: ["update"] }))
        prefetch(trpc.invitations.listTeamInvitations.queryOptions(ids));

    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    const moduleFlags = await resolveModuleFlags();
    const usable = (id: "d4h" | "skill-track") =>
        isModuleUsable(moduleFlags, id, enabledInSettings(settings));

    // D4H's Tasks card reads through the viewer's personal D4H token, and `listOpenTasks` throws
    // without one, so the section shows only when the token is there.
    let d4hTasks = false;
    if (
        team.d4h &&
        settings.integrations.d4h.enabled &&
        can({ d4hTask: ["view"] }) &&
        usable("d4h")
    ) {
        const userId = UserId.schema.parse(session.user.id);
        d4hTasks = (await getPersonalD4HAccessTokenForUser(organizationId, userId)) !== null;
        if (d4hTasks) {
            prefetch(
                trpc.d4hTasks.listOpenTasks.queryOptions({
                    organizationId,
                    teamId: team.d4h.d4hTeamId,
                }),
            );
        }
    }

    if (can({ skillCheckSession: ["view"] }) && usable("skill-track"))
        prefetch(trpc.skillCheckSessions.listSessions.queryOptions(ids));
    if (can({ skillCheck: ["view"] }) && usable("skill-track"))
        prefetch(trpc.skillChecks.listSkillChecks.queryOptions(ids));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <Team_Dashboard_Content d4hTasks={d4hTasks} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
