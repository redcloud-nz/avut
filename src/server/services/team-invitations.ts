/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import "server-only";

import { baseUrl } from "@/emails/base-url";
import TeamAccessGrantedEmail, { teamAccessGrantedSubject } from "@/emails/team-access-granted";
import { ConflictError, NotFoundError } from "@/lib/errors";
import {
    OrganizationInvitationData,
    type InvitationId,
    type OrganizationInvitationRecord,
} from "@/lib/schemas/organization-invitation";
import type { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { NoReplyEmailAddress, orgReplyTo, sendEmail } from "@/server/email";

import type { OrgServiceContext } from "./service-context";

/*
 * Invitations sent from team admin (#614). They are ordinary organization invitations (Better
 * Auth's `OrganizationInvitation`) with the `member` role and the team in `teamId`; accepting one
 * grants access to that team (`userRouter.acceptInvitation`). This module holds the rules around
 * them that don't need Better Auth: who can be invited, and which invitations belong to a team.
 * Sending and cancelling go through `auth.api` in `invitationsRouter`.
 */

/** What inviting an address to a team comes to. */
export type TeamInvitee =
    /** Already a member of the organization: grant access directly, no invitation. */
    | { kind: "member"; userId: UserId }
    /** Not a member: send an invitation. */
    | { kind: "new" };

/**
 * Decide what inviting `email` to a team does. A member of the organization is granted access
 * directly (Better Auth won't invite an existing member). Anyone else is invited, unless they
 * already have a pending, unexpired invitation to the organization: replacing it could swap an
 * org admin's invitation for a narrower one, so that's refused instead.
 * @param email The address, already lowercased.
 * @throws NotFoundError if the team isn't in the organization.
 * @throws ConflictError if the team isn't Active, the member's account is closed, or the address
 * already has a pending invitation.
 */
export async function resolveInvitee(
    ctx: OrgServiceContext,
    teamId: TeamId,
    email: string,
): Promise<TeamInvitee> {
    await requireActiveTeam(ctx, teamId);

    const member = await ctx.prisma.organizationUser.findFirst({
        where: { organizationId: ctx.organizationId, user: { email } },
        select: { userId: true, user: { select: { status: true } } },
    });
    if (member) {
        if (member.user.status === "Deleted") {
            throw new ConflictError(`The account for ${email} is closed.`);
        }
        return { kind: "member", userId: UserId.schema.parse(member.userId) };
    }

    const pending = await ctx.prisma.organizationInvitation.findFirst({
        where: {
            organizationId: ctx.organizationId,
            email,
            status: "pending",
            expiresAt: { gt: new Date() },
        },
        select: { teamId: true },
    });
    if (pending) {
        throw new ConflictError(
            pending.teamId === teamId
                ? `${email} already has a pending invitation to this team. Resend it from the list.`
                : `${email} already has a pending invitation to the organisation. An organisation admin can resend or cancel it.`,
        );
    }

    return { kind: "new" };
}

/**
 * A team's pending invitations, newest first. Includes those past their expiry, which stay
 * `pending` in the database; the list shows them as expired, and resending sends a fresh one.
 * @throws NotFoundError if the team isn't in the organization.
 */
export async function listPendingForTeam(
    ctx: OrgServiceContext,
    teamId: TeamId,
): Promise<OrganizationInvitationData[]> {
    await requireTeam(ctx, teamId);

    const invitations = await ctx.prisma.organizationInvitation.findMany({
        where: { organizationId: ctx.organizationId, teamId, status: "pending" },
        orderBy: { createdAt: "desc" },
    });

    return invitations.map(OrganizationInvitationData.fromRecord);
}

/**
 * One of a team's pending invitations (expired or not).
 * @throws NotFoundError if the invitation isn't a pending one for this team in the organization.
 */
export async function requirePendingById(
    ctx: OrgServiceContext,
    teamId: TeamId,
    invitationId: InvitationId,
): Promise<OrganizationInvitationRecord> {
    const invitation = await ctx.prisma.organizationInvitation.findFirst({
        where: { id: invitationId, organizationId: ctx.organizationId, teamId, status: "pending" },
    });
    if (!invitation) {
        throw new NotFoundError(`OrganizationInvitation(id=${invitationId}) not found.`);
    }
    return invitation;
}

/**
 * Email a member that they've been given access to a team, in place of an invitation. Never
 * throws: the grant is already made, so a failed send is reported in the result instead.
 * @returns Whether the email was handed to the mail service.
 */
export async function notifyAccessGranted(
    ctx: OrgServiceContext,
    teamId: TeamId,
    userId: UserId,
): Promise<boolean> {
    try {
        const [team, recipient, grantedBy] = await Promise.all([
            ctx.prisma.team.findUniqueOrThrow({
                where: { id: teamId, organizationId: ctx.organizationId },
                select: { name: true, slug: true, organization: { select: { name: true } } },
            }),
            ctx.prisma.user.findUniqueOrThrow({
                where: { id: userId },
                select: { name: true, email: true },
            }),
            ctx.prisma.user.findUniqueOrThrow({
                where: { id: ctx.userId },
                select: { name: true, email: true },
            }),
        ]);

        // A settings failure mustn't stop the email: it goes out without a Reply-To.
        let replyTo: string | undefined;
        try {
            replyTo = orgReplyTo(await getOrganizationSettings(ctx.organizationId));
        } catch (error) {
            console.error(
                `Failed to read the Reply-To for Organization(${ctx.organizationId}); sending the team access email without one`,
                error,
            );
        }

        const result = await sendEmail({
            from: NoReplyEmailAddress,
            to: recipient.email,
            ...(replyTo !== undefined && { replyTo }),
            subject: teamAccessGrantedSubject(team),
            react: TeamAccessGrantedEmail({
                organization: team.organization,
                team,
                recipientName: recipient.name,
                recipientEmail: recipient.email,
                grantedBy,
                teamUrl: team.slug ? `${baseUrl}/teams/${team.slug}` : `${baseUrl}/user`,
            }),
        });
        return result.ok;
    } catch (error) {
        console.error(
            `Failed to email User(${userId}) about access to Team(${teamId}) in Organization(${ctx.organizationId}):`,
            error,
        );
        return false;
    }
}

/**
 * The team, if it's in the organization and Active: only an Active team can be granted access to.
 * @throws NotFoundError if the team isn't in the organization.
 * @throws ConflictError if it isn't Active.
 */
export async function requireActiveTeam(ctx: OrgServiceContext, teamId: TeamId) {
    const team = await requireTeam(ctx, teamId);
    if (team.status !== "Active") {
        throw new ConflictError("Only active teams can invite people.");
    }
    return team;
}

async function requireTeam(ctx: OrgServiceContext, teamId: TeamId) {
    const team = await ctx.prisma.team.findUnique({
        where: { id: teamId, organizationId: ctx.organizationId },
        select: { id: true, status: true },
    });
    if (!team) throw new NotFoundError(`Team(id=${teamId}) not found.`);
    return team;
}
