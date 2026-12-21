/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import type { Role } from "@/lib/permissions";
import { OrganizationData } from "@/lib/schemas/organization";
import { OrganizationSettings } from "@/lib/schemas/organization-settings";
import { TeamData } from "@/lib/schemas/team";

import type { AuthSession } from "./auth";
import { getOrganizationSettings } from "./cache/organization-settings";
import { getOrganizationUserRolesOrNull } from "./cache/organization-user";
import { getTeamBySlug } from "./cache/team";
import prisma from "./prisma";
import { getSession, isAccountClosed, requireSession } from "./session";

export interface TeamAccess {
    session: AuthSession;
    team: TeamData;
    organization: OrganizationData;
    settings: OrganizationSettings;
    roles: Role[];
}

/**
 * The team scope's **entry gate**: resolve a team by slug and check the current user may enter
 * `/teams/[slug]`. Not-found unless the team exists, is `Active`, and the caller holds a
 * `TeamUser` grant on it (a non-member of its org also gets not-found); with no session it
 * redirects to sign-in. Returns the session, the team, and its organization, settings and the
 * caller's roles in it. The team layout passes it down as a promise (`TeamProvider`,
 * `OrganizationProvider`), and every team page's loader awaits it first: the layout doesn't block,
 * so those calls are what keep a refused viewer from the page's content.
 *
 * The grant is checked here, on entry, and nowhere else. Beyond the team itself, team pages read
 * through the ordinary organization procedures (`teams.listTeamMemberships`, …) with the team's
 * `organizationId` and `teamId`, and those are checked by the caller's org permissions. So the
 * grant isn't a data boundary: a team-only user is kept out of the org scope's pages (#528,
 * `requireOrganization`), but the org procedures would still answer them for other teams.
 *
 * Cached per request on the slug alone, like `requireOrganization`, and it shares
 * `getTeamAccess`'s lookup, so the layout's promise, a page's `generateMetadata` and its loader
 * cost one check between them.
 */
export const requireTeam = cache(async (slug: string): Promise<TeamAccess> => {
    // Side by side: `getTeamAccess` reads the same `cache()`d session.
    const [, access] = await Promise.all([requireSession(), getTeamAccess(slug)]);
    return access ?? notFound();
});

/**
 * `requireTeam` without the throws, for `generateMetadata`, which must not redirect: `null` when
 * there's no session (or a closed account), the team isn't `Active`, the caller isn't a member of
 * its org, or holds no grant on it. A page's `generateMetadata` checks it before reading any
 * record, so a refused viewer's `<title>` never names one. An unknown slug still throws
 * `notFound()`, from `getTeamBySlug`.
 *
 * Cached per request on the slug. Round trips: the session and the team (`"use cache"`,
 * cross-request) concurrently, then settings and roles (both `"use cache"`) and the grant
 * concurrently. The grant query is deliberately uncached, and it reads the team's status and slug
 * too: those, not the cached team's, are what gate entry, so a revoked grant, an archived team or
 * a renamed slug takes effect on the next load even if a `revalidateTeam` was missed. The cached
 * status is only an early exit.
 */
export const getTeamAccess = cache(async (slug: string): Promise<TeamAccess | null> => {
    const [session, { organization, ...team }] = await Promise.all([
        getSession(),
        getTeamBySlug(slug),
    ]);

    if (!session || isAccountClosed(session) || team.status !== "Active") return null;

    const [settings, roles, grant] = await Promise.all([
        getOrganizationSettings(organization.id),
        getOrganizationUserRolesOrNull(organization.id, session.user.id),
        prisma.teamUser.findUnique({
            where: { teamId_userId: { teamId: team.id, userId: session.user.id } },
            select: { team: { select: { status: true, slug: true } } },
        }),
    ]);

    // The slug check covers a rename whose old-slug cache entry wasn't cleared: the grant is
    // looked up by team id, so without it a stale entry would still admit under the old slug.
    if (!roles || !grant || grant.team.status !== "Active" || grant.team.slug !== slug) {
        return null;
    }

    return { session, team, organization, settings, roles };
});
