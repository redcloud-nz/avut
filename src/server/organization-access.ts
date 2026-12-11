/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
import "server-only";

import { forbidden, notFound } from "next/navigation";
import { cache } from "react";

import {
    canOpenOrganizationScope,
    hasAnyRoleWithPermissions,
    Permissions,
    Role,
} from "@/lib/permissions";
import { OrganizationData } from "@/lib/schemas/organization";
import { OrganizationSettings } from "@/lib/schemas/organization-settings";

import type { AuthSession } from "./auth";
import { getOrganizationBySlug } from "./cache/organization";
import { getOrganizationSettings } from "./cache/organization-settings";
import { getOrganizationUserRoles } from "./cache/organization-user";
import { requireSession } from "./session";

export interface OrganizationAccess {
    session: AuthSession;
    organization: OrganizationData;
    settings: OrganizationSettings;
    roles: Role[];
}

/**
 * The org scope's **entry gate**: resolve an organization by slug, verifying that the current
 * user is signed in, a member of it, and holds `organization: ["view"]` there (#528). Anyone
 * else gets not-found, as team scope's `requireTeam` does: a member whose roles are all team
 * work (`member`, `i3-editor`, `skills-assessor`) uses their teams instead. Returns the session,
 * organization, settings and the caller's roles so callers need only one call.
 *
 * The org layout and every org page call it, so it gates the scope's pages. It isn't a data
 * boundary: the org procedures check the caller's org roles, not this, because team pages call
 * them too.
 *
 * Cached per request on the slug alone — deliberately not parameterised by permissions,
 * because React `cache` keys by argument identity and a fresh object literal per call
 * would defeat deduplication every time. Use `requireOrganizationWith` for anything
 * that needs a permission.
 */
export const requireOrganization = cache(async (slug: string): Promise<OrganizationAccess> => {
    const [session, organization] = await Promise.all([
        requireSession(),
        getOrganizationBySlug(slug),
    ]);

    const [settings, roles] = await Promise.all([
        getOrganizationSettings(organization.id),
        getOrganizationUserRoles(organization.id, session.user.id),
    ]);

    if (!canOpenOrganizationScope(roles)) return notFound();

    return { session, organization, settings, roles };
});

/**
 * As `requireOrganization`, additionally requiring `permissions`.
 *
 * Evaluated in memory against the roles `requireOrganization` already loaded — the same
 * approach as `hasPermission` in `@/server/trpc-context` — rather than a second round trip
 * through Better Auth's `hasPermission`. `organization: ["view"]` needn't be part of
 * `permissions`: `requireOrganization` has already checked it.
 *
 * Denial raises Next's `forbidden()` interrupt rather than throwing: a thrown error would reach
 * the client error boundary with its class dropped and, in production, its message replaced, so
 * the reason would never be shown. A non-member, or a member without `organization: ["view"]`,
 * never gets this far — `requireOrganization` already responds with not-found.
 */
export async function requireOrganizationWith(
    slug: string,
    permissions: Permissions,
): Promise<OrganizationAccess> {
    const access = await requireOrganization(slug);

    if (!hasAnyRoleWithPermissions(access.roles, permissions)) forbidden();
    return access;
}
