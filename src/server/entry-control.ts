/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 */

import "server-only";

import type { Route } from "next";

import { hasAnyRoleWithPermissions, parseStoredRoles } from "@/lib/permissions";
import { route } from "@/lib/routes";
import prisma from "@/server/prisma";
import { requireSession } from "@/server/session";

export interface EntryControlProceed {
    status: "Proceed";
    /** The one place the caller can go: an org's scope root, or a team's. */
    href: Route;
}

export interface EntryControlSelect {
    status: "Select";
}

export type EntryControl = EntryControlProceed | EntryControlSelect;

/**
 * The single-destination shortcut for landing pages (post-sign-in, `/orgs`) — never called by
 * `/user` itself, which always renders the dashboard (fetching its own data over tRPC) so it's a
 * real destination rather than a bounce.
 *
 * The caller's destinations are the orgs they can open (`organization: ["view"]`, #528) and their
 * teams in orgs they can't, which is what the scope switcher offers as links. With exactly one and
 * no pending invitation, proceed straight there; otherwise land on the dashboard to pick one.
 */
export async function getEntryControl(): Promise<EntryControl> {
    const session = await requireSession();

    const [memberships, teamGrants, hasPendingInvitation] = await Promise.all([
        prisma.organizationUser.findMany({
            where: { userId: session.user.id },
            select: { role: true, organization: { select: { id: true, slug: true } } },
        }),
        // The same grants the switcher lists (`TeamUsers.listForCaller`): slugged, Active teams.
        prisma.teamUser.findMany({
            where: { userId: session.user.id, team: { slug: { not: null }, status: "Active" } },
            select: { team: { select: { slug: true, organizationId: true } } },
        }),
        prisma.organizationInvitation
            .count({
                where: { email: session.user.email, status: "pending" },
            })
            .then((count) => count > 0),
    ]);

    if (hasPendingInvitation) return { status: "Select" };

    const openable = memberships.filter((m) =>
        hasAnyRoleWithPermissions(parseStoredRoles(m.role), { organization: ["view"] }),
    );
    const openableIds = new Set(openable.map((m) => m.organization.id));
    const teamsOnly = teamGrants.filter((g) => !openableIds.has(g.team.organizationId));

    const destinations: Route[] = [
        ...openable.map((m) => route("/orgs/[slug]", { slug: m.organization.slug })),
        ...teamsOnly.flatMap(({ team: { slug } }) =>
            slug ? [route("/teams/[slug]", { slug })] : [],
        ),
    ];

    return destinations.length === 1
        ? { status: "Proceed", href: destinations[0] }
        : { status: "Select" };
}
