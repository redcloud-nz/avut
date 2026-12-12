/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { trpc } from "@/trpc/client";
import { createEffects, invalidate } from "@/trpc/mutation-effector";

/**
 * Team user rows carry each user's organization roles, so any role change touches the
 * organization's team user lists, on every team.
 */
function teamUserListEffects(vars: { organizationId: string }) {
    return [
        invalidate(
            trpc.teamUsers.listTeamUsers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.teamUsers.listGrantableUsers.queryFilter({ organizationId: vars.organizationId }),
        ),
    ];
}

/**
 * A single-role grant/revoke (`grantMemberRole`/`revokeMemberRole`) changes the member's roles
 * as `setOrganizationMemberRole` does, and also who can be picked as a session assessor.
 */
function memberRoleGrantEffects(vars: { organizationId: string; userId: string }) {
    return [
        ...teamUserListEffects(vars),
        invalidate(
            trpc.organizations.listMembersForRoleGrant.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(
            trpc.organizations.listMembers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(trpc.users.getUser.queryFilter({ userId: vars.userId })),
        invalidate(
            trpc.organizations.getMyRoles.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.skillCheckSessions.listEligibleAssessors.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
    ];
}

/**
 * Replacing a member's roles (`setOrganizationMemberRole`, or `teamUsers.grantTeamAccess` with
 * roles) changes the member lists, the user's page, the team user rows, and who can be picked
 * as a session assessor. It also changes the caller's own roles when they edit themselves (an
 * admin can, from a team user row).
 */
export function setMemberRolesEffects(vars: { organizationId: string; userId: string }) {
    return [
        invalidate(
            trpc.organizations.getOrganizationAsAdmin.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.organizations.listOrganizations.queryFilter()),
        ...memberRoleGrantEffects(vars),
    ];
}

/**
 * Cache effects for `organizations` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 * The membership mutations (`allowSystemAdmin`) were originally only called from the
 * system-administration console, so they invalidate this router's own
 * `getOrganizationAsAdmin`/`listOrganizations` and `users.getUser` queries.
 * `removeOrganizationMember`/`setOrganizationMemberRole` are now also called from the org-admin
 * users pages (`update-user.tsx`/`delete-user.tsx`), which read the member list via
 * `listMembers`.
 */
export const organizationsEffects = createEffects<"organizations">()({
    addOrganizationMember: (vars) => [
        invalidate(
            trpc.organizations.getOrganizationAsAdmin.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.organizations.listOrganizations.queryFilter()),
        invalidate(trpc.users.getUser.queryFilter({ userId: vars.userId })),
        invalidate(
            trpc.organizations.listMembers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.organizations.listMembersForRoleGrant.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
    ],
    createOrganization: () => [invalidate(trpc.organizations.listOrganizations.queryFilter())],
    grantMemberRole: (vars) => memberRoleGrantEffects(vars),
    makeOwner: (vars) => [
        ...teamUserListEffects(vars),
        invalidate(
            trpc.organizations.getOrganizationAsAdmin.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.organizations.listOrganizations.queryFilter()),
        invalidate(trpc.users.getUser.queryFilter({ userId: vars.userId })),
        invalidate(
            trpc.organizations.listMembers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.organizations.listMembersForRoleGrant.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
    ],
    removeOrganizationMember: (vars) => [
        invalidate(
            trpc.organizations.getOrganizationAsAdmin.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.organizations.listOrganizations.queryFilter()),
        // Removal drops the member's team grants; covers an admin removing themselves.
        invalidate(trpc.user.listTeamGrants.queryFilter()),
        invalidate(trpc.users.getUser.queryFilter({ userId: vars.userId })),
        invalidate(
            trpc.organizations.listMembers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.organizations.listMembersForRoleGrant.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        // `removeOrganizationMember` deletes the member's team access grants.
        invalidate(
            trpc.teamUsers.listGrantableUsers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.teamUsers.listTeamUsers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({
                organizationId: vars.organizationId,
                userId: vars.userId,
            }),
        ),
    ],
    removeOwner: (vars) => [
        ...teamUserListEffects(vars),
        invalidate(
            trpc.organizations.getOrganizationAsAdmin.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.organizations.listOrganizations.queryFilter()),
        invalidate(trpc.users.getUser.queryFilter({ userId: vars.userId })),
        invalidate(
            trpc.organizations.listMembers.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.organizations.listMembersForRoleGrant.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
    ],
    revokeMemberRole: (vars) => memberRoleGrantEffects(vars),
    setOrganizationMemberRole: (vars) => setMemberRolesEffects(vars),
});
