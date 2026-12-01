/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { trpc } from "@/trpc/client";
import { createEffects, invalidate, write } from "@/trpc/mutation-effector";

/**
 * Cache effects for `teams` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 */
const teamCaches = (vars: { organizationId: string; teamId: string }) => [
    invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
    invalidate(
        trpc.teams.getTeam.queryFilter({
            organizationId: vars.organizationId,
            teamId: vars.teamId,
        }),
    ),
    invalidate(
        trpc.teams.listTeamMemberships.queryFilter({
            organizationId: vars.organizationId,
            teamId: vars.teamId,
        }),
    ),
    // A D4H sync adds and withdraws memberships, which drive the access list's "Team member" badge.
    invalidate(
        trpc.teamUsers.listTeamUsers.queryFilter({
            organizationId: vars.organizationId,
            teamId: vars.teamId,
        }),
    ),
    // D4H team unlink/sync also drops or refreshes the org-level
    // `Organization_D4H` row and its cached metadata.
    invalidate(trpc.teams.getOrganizationD4H.queryFilter({ organizationId: vars.organizationId })),
];

export const teamsEffects = createEffects<"teams">()({
    archiveTeam: (vars, { updated }) => [
        write(
            trpc.teams.getTeam.queryKey({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
            updated,
        ),
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({ organizationId: vars.organizationId }),
        ),
        // The scope switcher lists Active, slugged teams by name, under their org.
        invalidate(trpc.user.listTeamGrants.queryFilter()),
    ],
    restoreTeam: (vars, { updated }) => [
        write(
            trpc.teams.getTeam.queryKey({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
            updated,
        ),
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({ organizationId: vars.organizationId }),
        ),
        // The scope switcher lists Active, slugged teams by name, under their org.
        invalidate(trpc.user.listTeamGrants.queryFilter()),
    ],
    recoverTeam: (vars, { updated }) => [
        write(
            trpc.teams.getTeam.queryKey({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
            updated,
        ),
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
        // `listUserTeams` leaves out teams in the Rubbish bin, so a recovered team reappears there.
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
        // The scope switcher lists Active, slugged teams by name, under their org.
        invalidate(trpc.user.listTeamGrants.queryFilter()),
    ],
    createTeam: (vars) => [
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
    ],
    deleteTeam: (vars) => [
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
        // The scope switcher lists Active, slugged teams by name, under their org.
        invalidate(trpc.user.listTeamGrants.queryFilter()),
    ],
    // Linking imports nobody, so the memberships are untouched; the first sync refreshes them.
    linkTeamToD4H: (vars, { updated }) => [
        write(
            trpc.teams.getTeam.queryKey({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
            updated,
        ),
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
        invalidate(
            trpc.teams.getOrganizationD4H.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    unlinkTeamFromD4H: (vars) => teamCaches(vars),
    executeD4HTeamSyncPlan: (vars, { plan }) =>
        teamCaches({ organizationId: vars.organizationId, teamId: plan.teamId }),
    syncOrganizationD4H: (vars) => [
        invalidate(
            trpc.teams.getOrganizationD4H.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    unlinkOrganizationFromD4H: (vars) => [
        invalidate(
            trpc.teams.getOrganizationD4H.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    createTeamMembership: (vars) => [
        invalidate(
            trpc.teams.listTeamMemberships.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
        invalidate(
            trpc.teams.listTeamMemberships.queryFilter({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
        ),
        // The team's access list shows a "Team member" badge per user.
        invalidate(
            trpc.teamUsers.listTeamUsers.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
    ],
    deleteTeamMembership: (vars) => [
        invalidate(
            trpc.teams.listTeamMemberships.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
        invalidate(
            trpc.teams.listTeamMemberships.queryFilter({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
        ),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
        // The team's access list shows a "Team member" badge per user.
        invalidate(
            trpc.teamUsers.listTeamUsers.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
    ],
    recoverTeamMembership: (vars) => [
        invalidate(
            trpc.teams.listTeamMemberships.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
        invalidate(
            trpc.teams.listTeamMemberships.queryFilter({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
        ),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
        // The team's access list shows a "Team member" badge per user.
        invalidate(
            trpc.teamUsers.listTeamUsers.queryFilter({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
        ),
    ],
    updateTeam: (vars, { updated }) => [
        write(
            trpc.teams.getTeam.queryKey({
                organizationId: vars.organizationId,
                teamId: vars.teamId,
            }),
            updated,
        ),
        invalidate(trpc.teams.listTeams.queryFilter({ organizationId: vars.organizationId })),
        invalidate(
            trpc.teamUsers.listUserTeams.queryFilter({ organizationId: vars.organizationId }),
        ),
        // Skill check sessions show their team's name.
        invalidate(
            trpc.skillCheckSessions.listSessions.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.skillCheckSessions.getSession.pathFilter()),
        // The scope switcher lists Active, slugged teams by name, under their org.
        invalidate(trpc.user.listTeamGrants.queryFilter()),
    ],
});
