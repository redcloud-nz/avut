/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { QueryClient } from "@tanstack/react-query";

import { OrganizationId } from "@/lib/schemas/organization";
import { PersonId } from "@/lib/schemas/person";
import { TeamId } from "@/lib/schemas/team";
import { TeamMembershipId } from "@/lib/schemas/team-membership";
import { trpc } from "@/trpc/client";
import type { MutationEffect } from "@/trpc/mutation-effector";

import { teamsEffects } from "./teams-effects";

describe("teamsEffects (membership lists)", () => {
    const T = {
        org: OrganizationId.create(),
        team: TeamId.create(),
        person: PersonId.create(),
        membership: TeamMembershipId.create(),
    };

    /** The `listTeamMemberships` lists a page can have cached: a team's, a person's, the org's. */
    const cachedLists = {
        team: trpc.teams.listTeamMemberships.queryKey({ organizationId: T.org, teamId: T.team }),
        person: trpc.teams.listTeamMemberships.queryKey({
            organizationId: T.org,
            personId: T.person,
        }),
        organization: trpc.teams.listTeamMemberships.queryKey({ organizationId: T.org }),
    };

    /** Which of `cachedLists` the invalidate effects in `effects` would refresh. */
    function refreshed(effects: MutationEffect[]) {
        const client = new QueryClient();
        for (const queryKey of Object.values(cachedLists)) client.setQueryData(queryKey, []);
        const cache = client.getQueryCache();
        const hit = new Set<string>();
        for (const effect of effects) {
            if (effect.type !== "invalidate") continue;
            for (const query of cache.findAll(effect.filter))
                hit.add(JSON.stringify(query.queryKey));
        }
        return Object.entries(cachedLists)
            .filter(([, queryKey]) => hit.has(JSON.stringify(queryKey)))
            .map(([name]) => name);
    }

    const membershipVars = {
        organizationId: T.org,
        teamId: T.team,
        personId: T.person,
        teamMembershipId: T.membership,
    };

    // #659: the organization-wide list was missed, so the change personnel dialog went stale.
    it.each(["createTeamMembership", "deleteTeamMembership", "recoverTeamMembership"] as const)(
        "%s refreshes the team's, the person's and the organization's lists",
        (procedure) => {
            const effects = (teamsEffects[procedure] as (vars: unknown) => MutationEffect[])(
                membershipVars,
            );
            expect(refreshed(effects)).toEqual(["team", "person", "organization"]);
        },
    );

    // #658: a person's and the organization's lists leave out a team in the Rubbish bin.
    it.each(["deleteTeam", "recoverTeam"] as const)(
        "%s refreshes every membership list",
        (procedure) => {
            const effects = (
                teamsEffects[procedure] as (vars: unknown, data: unknown) => MutationEffect[]
            )({ organizationId: T.org, teamId: T.team }, { updated: {} });
            expect(refreshed(effects)).toEqual(["team", "person", "organization"]);
        },
    );
});
