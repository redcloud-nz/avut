/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { D4HProviderMetadata } from "@/lib/schemas/d4h-provider-metadata";
import type { D4HOrganisation } from "@/lib/schemas/d4h/organisation";
import type { D4HTeamDetail } from "@/lib/schemas/d4h/team";
import type { D4HWhoami } from "@/lib/schemas/d4h/whoami";

import { DEMO_D4H_TEAM_SUBDOMAIN, DEMO_D4H_TIMEZONE, DemoD4HIds } from "./ids";
import { DEMO_D4H_WHOAMI_MEMBER_INDEX, demoD4HMembers } from "./members";

/** The demo D4H organisation, as `GET …/organisations/{id}` answers it. */
export const DEMO_D4H_ORGANISATION: D4HOrganisation = {
    id: DemoD4HIds.organisation,
    resourceType: "Organisation",
    title: "Erehwon Civil Defence",
    timezone: DEMO_D4H_TIMEZONE,
    currency: "NZD",
    reportingStartDay: 1,
    reportingStartMonth: 7,
    createdAt: "2024-03-01T00:00:00Z",
    updatedAt: "2025-06-15T00:00:00Z",
};

/** The demo D4H team, as `GET …/teams/{id}` answers it. */
export const DEMO_D4H_TEAM: D4HTeamDetail & {
    owner: { id: number; resourceType: "Organisation" };
} = {
    id: DemoD4HIds.team,
    resourceType: "Team",
    title: "Erehwon Response Team",
    timezone: DEMO_D4H_TIMEZONE,
    subdomain: DEMO_D4H_TEAM_SUBDOMAIN,
    owner: { id: DemoD4HIds.organisation, resourceType: "Organisation" },
};

/** What the demo token may do in the demo team. */
const DEMO_D4H_PERMISSIONS: Record<string, Record<string, boolean>> = {
    Equipment: { READ: true, UPDATE: true, CREATE: true },
    Member: { READ: true, UPDATE: true, CREATE: true },
};

const whoamiMember = demoD4HMembers[DEMO_D4H_WHOAMI_MEMBER_INDEX];

/**
 * The demo token's whoami: one membership, Harriet Blackwood's member in the demo team (the person
 * the demo owner login is linked to).
 */
export const DEMO_D4H_WHOAMI: D4HWhoami = {
    account: { id: DemoD4HIds.account, resourceType: "Account" },
    members: [
        {
            id: whoamiMember.id,
            resourceType: "Member",
            hasAccess: true,
            name: whoamiMember.name,
            owner: {
                id: DEMO_D4H_TEAM.id,
                resourceType: "Team",
                title: DEMO_D4H_TEAM.title,
                owner: { id: DEMO_D4H_ORGANISATION.id, resourceType: "Organisation" },
            },
            permissions: DEMO_D4H_PERMISSIONS,
        },
    ],
};

/**
 * The `ProviderCredential.metadata` a demo token holds, built from the whoami and organisation the
 * way `computeD4HTokenMetadata` builds a real token's.
 */
export function demoD4HProviderMetadata(): D4HProviderMetadata {
    const organisation = {
        id: DEMO_D4H_ORGANISATION.id,
        resourceType: "Organisation" as const,
        title: DEMO_D4H_ORGANISATION.title,
    };
    return {
        provider: "D4H",
        serverCode: "demo",
        d4HTeams: DEMO_D4H_WHOAMI.members.map((member) => ({
            id: member.owner.id,
            resourceType: "Team",
            title: member.owner.title,
            owner: organisation,
            permissions: member.permissions,
        })),
        d4HOrganisations: [organisation],
    };
}
