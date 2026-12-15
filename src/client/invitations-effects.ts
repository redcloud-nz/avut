/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { trpc } from "@/trpc/client";
import { createEffects, invalidate } from "@/trpc/mutation-effector";

/**
 * Cache effects for `invitations` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 */
export const invitationsEffects = createEffects<"invitations">()({
    cancelInvitation: (vars) => [
        invalidate(
            trpc.invitations.listInvitations.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    // `createInvitation` also refreshes `personnel.getInviteState` when it carries a `personId` —
    // that's `invite-person.tsx`'s dialog, whose state (Linked / AlreadyMember / Invite) depends
    // on whether an invitation is now pending for that person.
    createInvitation: (vars) => [
        invalidate(
            trpc.invitations.listInvitations.queryFilter({ organizationId: vars.organizationId }),
        ),
        ...(vars.personId
            ? [
                  invalidate(
                      trpc.personnel.getInviteState.queryFilter({
                          organizationId: vars.organizationId,
                          personId: vars.personId,
                      }),
                  ),
              ]
            : []),
    ],
    // A team invitation also shows in the organization's list. Inviting an existing member grants
    // access instead, which changes the team's Users list and the grantable users.
    cancelTeamInvitation: (vars) => teamInvitationEffects(vars),
    createTeamInvitation: (vars) => [
        ...teamInvitationEffects(vars),
        invalidate(
            trpc.teamUsers.listTeamUsers.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
        invalidate(
            trpc.teamUsers.listGrantableUsers.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
        // Partial key: the granted user's id isn't in `vars`.
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    resendTeamInvitation: (vars) => teamInvitationEffects(vars),
    // The new account is signed in on success, so the landing page's `viewer` — and the session
    // itself — have both changed underneath their cached copies.
    signUp: (vars) => [
        invalidate(trpc.invitations.getLanding.queryFilter({ invitationId: vars.invitationId })),
        invalidate(trpc.user.getSession.queryFilter()),
    ],
});

function teamInvitationEffects(vars: { organizationId: string; teamId: string }) {
    return [
        invalidate(
            trpc.invitations.listTeamInvitations.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
        invalidate(
            trpc.invitations.listInvitations.queryFilter({ organizationId: vars.organizationId }),
        ),
    ];
}
