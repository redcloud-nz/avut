/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import "server-only";

import { NotFoundError, ValidationError } from "@/lib/errors";
import { hasOwnerRole } from "@/lib/permissions";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import type { UserId } from "@/lib/schemas/user";
import { revalidateOrganizationUser } from "@/server/cache/organization-user-revalidate";

import type { OrgServiceContext } from "./service-context";

/** What `checkRoles` found: the membership, and whether `roles` would change its roles. */
export interface RoleCheck {
    membershipId: string;
    /** The stored (comma-joined) `OrganizationUser.role` value. */
    stored: string;
    /**
     * Whether `roles` differs, as a set, from the stored value's form defaults
     * (`OrganizationRole.formDefaults`), so a stored covered role (`admin,member`) sent back as
     * `["admin"]` doesn't read as a change.
     */
    changed: boolean;
}

/**
 * Check a new non-owner role set against a member's membership, without writing anything: the
 * member must belong to the organization, and the set may only be empty for an owner.
 * @throws NotFoundError if the user isn't a member of the organization.
 * @throws ValidationError if `roles` is empty and the member isn't an owner.
 */
export async function checkRoles(
    ctx: OrgServiceContext,
    userId: UserId,
    roles: OrganizationRole[],
): Promise<RoleCheck> {
    const membership = await ctx.prisma.organizationUser.findFirst({
        where: { organizationId: ctx.organizationId, userId },
        select: { id: true, role: true },
    });
    if (!membership) throw new NotFoundError("That user is not a member of this organisation.");

    // An owner may hold no other role; anyone else needs at least one.
    if (roles.length === 0 && !hasOwnerRole(membership.role)) {
        throw new ValidationError("Choose at least one role.");
    }

    const current = new Set(OrganizationRole.formDefaults(membership.role));
    const next = new Set(roles);
    const changed = current.size !== next.size || [...next].some((role) => !current.has(role));

    return { membershipId: membership.id, stored: membership.role, changed };
}

/**
 * Replace a member's non-owner roles. Ownership is granted and revoked separately
 * (`makeOwner`/`removeOwner`), so an existing `owner` grant is always kept.
 * @returns the membership's id and its non-owner roles after the change.
 * @throws NotFoundError if the user isn't a member of the organization.
 * @throws ValidationError if `roles` is empty and the member isn't an owner.
 */
export async function setRoles(
    ctx: OrgServiceContext,
    userId: UserId,
    roles: OrganizationRole[],
): Promise<{ id: string; roles: OrganizationRole[] }> {
    const check = await checkRoles(ctx, userId, roles);

    const [updated] = await ctx.prisma.$transaction(roleWrites(ctx, userId, check, roles));

    await revalidateOrganizationUser(userId);

    return { id: updated.id, roles };
}

/**
 * The writes that replace a member's non-owner roles (the membership update and its log entry),
 * built but not run, for a caller to put in its own `$transaction` beside other writes. `check`
 * is what `checkRoles` returned for the same `userId` and `roles`. An existing `owner` grant is
 * kept. The caller runs `revalidateOrganizationUser(userId)` once the transaction commits.
 */
export function roleWrites(
    ctx: OrgServiceContext,
    userId: UserId,
    check: RoleCheck,
    roles: OrganizationRole[],
) {
    const { membershipId, stored } = check;

    // Ownership is out-of-band here — preserve it if the member already has it.
    const role = hasOwnerRole(stored)
        ? ["owner", ...roles].join(",")
        : OrganizationRole.serialize(roles);

    const update = ctx.prisma.organizationUser.update({
        where: { id: membershipId },
        data: { role },
    });
    const log = ctx.logEvent({
        action: "Update",
        objectType: "OrganizationMembership",
        objectId: membershipId,
        changes: [],
        description: `Changed user ${userId} role from ${stored} to ${role}`,
    });
    return [update, log] as [typeof update, typeof log];
}
