/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { hasAnyRoleWithPermissions, type Role } from "./permissions";
import type { OrganizationId } from "./schemas/organization";
import type { TeamId } from "./schemas/team";

interface MembershipLike {
    roles: Role[];
    organization: { id: OrganizationId; name: string; slug: string };
}

interface TeamGrantLike {
    team: { id: TeamId; name: string; slug: string };
    organization: { id: OrganizationId; name: string; slug: string };
}

/** One organization and the caller's teams in it, as the scope switcher and user dashboard list them. */
export interface OrgTeamGroup<M extends MembershipLike, G extends TeamGrantLike> {
    organization: { id: OrganizationId; name: string; slug: string };
    /** The caller's membership, or `null` when they reach the org only through a team grant. */
    membership: M | null;
    /** Whether the caller can open the org scope (`organization: ["view"]`); otherwise its row is a plain label. */
    canOpen: boolean;
    teams: G["team"][];
}

/**
 * Groups the caller's team grants (`user.listTeamGrants`) under their organizations
 * (`user.listMemberships`), ordered by org name; teams keep the grants' order (by team name).
 * A grant in an org the caller isn't a member of still gets its org's group.
 */
export function groupTeamsByOrganization<M extends MembershipLike, G extends TeamGrantLike>(
    memberships: M[],
    teamGrants: G[],
): OrgTeamGroup<M, G>[] {
    const groups = new Map<OrganizationId, OrgTeamGroup<M, G>>();

    for (const membership of memberships) {
        groups.set(membership.organization.id, {
            organization: membership.organization,
            membership,
            canOpen: hasAnyRoleWithPermissions(membership.roles, { organization: ["view"] }),
            teams: [],
        });
    }
    for (const grant of teamGrants) {
        let group = groups.get(grant.organization.id);
        if (!group) {
            group = {
                organization: grant.organization,
                membership: null,
                canOpen: false,
                teams: [],
            };
            groups.set(grant.organization.id, group);
        }
        group.teams.push(grant.team);
    }

    return [...groups.values()].sort((a, b) =>
        a.organization.name.localeCompare(b.organization.name),
    );
}
