/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { OrganizationRole } from "@/lib/schemas/organization-role";
import { TeamId } from "@/lib/schemas/team";
import { TeamUserData } from "@/lib/schemas/team-user";
import { UserId } from "@/lib/schemas/user";
import * as OrganizationMembers from "@/server/services/organization-members";
import * as TeamUsers from "@/server/services/team-users";

import { createTrpcRouter, organizationProcedure } from "../init";

/**
 * Team access grants (`TeamUser`): which members of the organization may use a team's scope.
 * Viewing takes `member: ["view"]`, and granting or revoking takes `member: ["update"]`, the
 * same permissions as managing the organization's users.
 */
export const teamUsersRouter = createTrpcRouter({
    /**
     * Grant a member access to one of the organization's teams, and optionally set their
     * organization roles. `roles` is checked against the membership before anything is written,
     * so a refused role set grants nothing; the roles are only written (and logged) when they
     * differ from the member's current ones. A failure after the grant leaves the grant in place.
     * @throws TRPCError(NOT_FOUND) if the team isn't in the organization, or the user isn't an
     * (undeleted) member of it.
     * @throws TRPCError(CONFLICT) if the team isn't Active, or the user already has access.
     * @throws TRPCError(BAD_REQUEST) if `roles` is empty and the member isn't an owner.
     */
    grantTeamAccess: organizationProcedure({ member: ["update"] })
        .input(
            z.object({
                teamId: TeamId.schema,
                userId: UserId.schema,
                roles: OrganizationRole.roleSetSchema.optional(),
            }),
        )
        .output(z.void())
        .mutation(async ({ ctx, input: { teamId, userId, roles } }) => {
            const roleCheck = roles && (await OrganizationMembers.checkRoles(ctx, userId, roles));
            await TeamUsers.grant(ctx, teamId, userId);
            if (roles && roleCheck?.changed) {
                await OrganizationMembers.setRoles(ctx, userId, roles);
            }
        }),

    /**
     * The organization's members who can be granted access to a team: no grant on it yet, and
     * an account that isn't soft-deleted.
     * @throws TRPCError(NOT_FOUND) if the team isn't in the organization.
     */
    listGrantableUsers: organizationProcedure({ member: ["view"] })
        .input(z.object({ teamId: TeamId.schema }))
        .output(z.array(TeamUserData.grantableUserSchema))
        .query(async ({ ctx, input: { teamId } }) => {
            return await TeamUsers.listGrantableUsers(ctx, teamId);
        }),

    /**
     * The users granted access to a team.
     * @throws TRPCError(NOT_FOUND) if the team isn't in the organization.
     */
    listTeamUsers: organizationProcedure({ member: ["view"] })
        .input(z.object({ teamId: TeamId.schema }))
        .output(z.array(TeamUserData.teamGrantSchema))
        .query(async ({ ctx, input: { teamId } }) => {
            return await TeamUsers.listForTeam(ctx, teamId);
        }),

    /** The teams a user has been granted access to in the organization. */
    listUserTeams: organizationProcedure({ member: ["view"] })
        .input(z.object({ userId: UserId.schema }))
        .output(z.array(TeamUserData.userGrantSchema))
        .query(async ({ ctx, input: { userId } }) => {
            return await TeamUsers.listForUser(ctx, userId);
        }),

    /**
     * Revoke a user's access to a team.
     * @throws TRPCError(NOT_FOUND) if the user has no access to the team.
     */
    revokeTeamAccess: organizationProcedure({ member: ["update"] })
        .input(z.object({ teamId: TeamId.schema, userId: UserId.schema }))
        .output(z.void())
        .mutation(async ({ ctx, input: { teamId, userId } }) => {
            await TeamUsers.revoke(ctx, teamId, userId);
        }),
});
