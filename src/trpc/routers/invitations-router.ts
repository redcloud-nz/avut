/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { TRPCError } from "@trpc/server";

import { canOpenOrganizationScope, parseStoredRoles } from "@/lib/permissions";
import {
    InvitationId,
    InvitationLandingData,
    OrganizationInvitationData,
} from "@/lib/schemas/organization-invitation";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { PasswordSchema } from "@/lib/schemas/password";
import { PersonId } from "@/lib/schemas/person";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { auth } from "@/server/auth";
import { formatActorLabel, recordLogEntry, type LogEntryRef } from "@/server/log-entry";
import * as TeamInvitations from "@/server/services/team-invitations";
import * as TeamUsers from "@/server/services/team-users";
import { withoutVerificationOtpEmail } from "@/server/verification-otp-suppression";

import { createTrpcRouter, organizationProcedure, publicProcedure } from "../init";

/**
 * Router for organization invitations — both the public landing page an invitation email links to
 * (`getLanding`, `signUp`; answering an invitation as a signed-in user lives in `userRouter`), and
 * the org-admin invitation management procedures (`createInvitation`, `cancelInvitation`,
 * `listInvitations`), and team admin's (`createTeamInvitation`, `cancelTeamInvitation`,
 * `listTeamInvitations`, `resendTeamInvitation`).
 *
 * Team admin's procedures take `member: ["update"]`, the permission that grants team access,
 * rather than `invitation: [...]`. Better Auth still checks `invitation: ["create"]`/`["cancel"]`
 * on the caller when they call through to it; today every role with `member: ["update"]` holds
 * both. A role that gets one without the other will need these procedures to stop calling
 * `auth.api` as the caller.
 */
export const invitationsRouter = createTrpcRouter({
    /**
     * Cancels a pending invitation. Better Auth flips `status` to `canceled` — the row is never
     * deleted, so it stays visible in `listInvitations`'s history.
     */
    cancelInvitation: organizationProcedure({ invitation: ["cancel"] })
        .input(z.object({ invitationId: InvitationId.schema }))
        .mutation(async ({ ctx, input }) => {
            await auth.api.cancelInvitation({
                headers: await ctx.getHeaders(),
                body: { invitationId: input.invitationId },
            });

            await ctx.logEvent({
                action: "Revoke",
                objectType: "OrganizationInvitation",
                objectId: input.invitationId,
                changes: [],
                description: `Revoked invitation ${input.invitationId}`,
            });
        }),

    /**
     * Cancels one of a team's pending invitations (team admin).
     * @throws TRPCError(NOT_FOUND) if it isn't a pending invitation for this team.
     */
    cancelTeamInvitation: organizationProcedure({ member: ["update"] })
        .input(z.object({ teamId: TeamId.schema, invitationId: InvitationId.schema }))
        .output(z.void())
        .mutation(async ({ ctx, input }) => {
            const invitation = await TeamInvitations.requirePendingById(
                ctx,
                input.teamId,
                input.invitationId,
            );

            await auth.api.cancelInvitation({
                headers: await ctx.getHeaders(),
                body: { invitationId: invitation.id },
            });

            await ctx.logEvent({
                action: "Revoke",
                objectType: "OrganizationInvitation",
                objectId: invitation.id,
                changes: [],
                description: `Revoked the invitation for ${invitation.email} to join the team`,
                refs: teamRefs(input.teamId),
            });
        }),

    /**
     * Sends (or, with `resend`, replaces) an invitation to join the organization. `personId`
     * carries through to the membership `afterAcceptInvitation` creates, linking the new account
     * back to an existing personnel record.
     */
    createInvitation: organizationProcedure({ invitation: ["create"] })
        .input(
            z.object({
                email: z.email(),
                roles: OrganizationRole.assignmentSchema,
                personId: PersonId.schema.optional(),
                resend: z.boolean().optional(),
            }),
        )
        .mutation(async ({ ctx, input }) => {
            const email = input.email.toLowerCase();

            const invitation = await auth.api.createInvitation({
                headers: await ctx.getHeaders(),
                body: {
                    email,
                    role: input.roles,
                    organizationId: ctx.organizationId,
                    resend: input.resend ?? false,
                    ...(input.personId ? { personId: input.personId } : {}),
                },
            });

            await ctx.logEvent({
                action: "Create",
                objectType: "OrganizationInvitation",
                objectId: invitation.id,
                changes: [],
                description: `Invited ${email} to join as ${OrganizationRole.serialize(input.roles)}`,
            });

            return { invitation };
        }),

    /**
     * Brings someone into a team from team admin (#614). Someone who isn't a member of the
     * organization is invited to join it with `roles`, and accepting grants them access to the
     * team (`userRouter.acceptInvitation`). A member is granted access straight away and emailed
     * to say so, since Better Auth won't invite an existing member; their roles are left as they
     * are (`roles` is ignored), so a default never replaces roles they already hold.
     * @throws TRPCError(NOT_FOUND) if the team isn't in the organization.
     * @throws TRPCError(CONFLICT) if the team isn't Active, the address already has a pending
     * invitation, the member's account is closed, or they already have access.
     */
    createTeamInvitation: organizationProcedure({ member: ["update"] })
        .input(
            z.object({
                teamId: TeamId.schema,
                email: z.email(),
                roles: OrganizationRole.assignmentSchema,
            }),
        )
        .output(
            z.discriminatedUnion("kind", [
                z.object({ kind: z.literal("granted"), emailSent: z.boolean() }),
                z.object({ kind: z.literal("invited"), email: z.email() }),
            ]),
        )
        .mutation(async ({ ctx, input }) => {
            const email = input.email.toLowerCase();
            const invitee = await TeamInvitations.resolveInvitee(ctx, input.teamId, email);

            if (invitee.kind === "member") {
                await TeamUsers.grant(ctx, input.teamId, invitee.userId);
                const emailSent = await TeamInvitations.notifyAccessGranted(
                    ctx,
                    input.teamId,
                    invitee.userId,
                );
                return { kind: "granted" as const, emailSent };
            }

            const invitation = await sendTeamInvitation({
                headers: await ctx.getHeaders(),
                organizationId: ctx.organizationId,
                teamId: input.teamId,
                email,
                roles: input.roles,
                resend: false,
            });

            await ctx.logEvent({
                action: "Create",
                objectType: "OrganizationInvitation",
                objectId: invitation.id,
                changes: [],
                description: `Invited ${email} to join the team as ${OrganizationRole.serialize(input.roles)}`,
                refs: teamRefs(input.teamId),
            });

            return { kind: "invited" as const, email };
        }),

    /**
     * Describes an invitation for its landing page, from the point of view of whoever is viewing
     * it. Unauthenticated: the invitation id is an unguessable secret delivered by email, and
     * holding it is what entitles the viewer to see this much.
     *
     * An unknown id is a `not-found` result rather than an error, so the page can render a
     * friendly explanation instead of an error boundary.
     *
     * @param ctx The (possibly unauthenticated) context.
     * @param input The invitation id from the link.
     * @returns The invitation's state and the viewer's relationship to it.
     */
    getLanding: publicProcedure
        .input(z.object({ invitationId: InvitationId.schema }))
        .output(InvitationLandingData.schema)
        .query(async ({ ctx, input }) => {
            const invitation = await ctx.prisma.organizationInvitation.findUnique({
                where: { id: input.invitationId },
                include: {
                    organization: { select: { name: true, slug: true } },
                    inviter: { select: { name: true } },
                    person: { select: { name: true } },
                },
            });

            if (!invitation) return { state: "not-found" as const };

            const email = invitation.email.toLowerCase();

            const state = (() => {
                if (invitation.status === "accepted") return "accepted" as const;
                if (invitation.status === "rejected") return "rejected" as const;
                if (invitation.status !== "pending") return "canceled" as const;
                return invitation.expiresAt.getTime() <= Date.now()
                    ? ("expired" as const)
                    : ("pending" as const);
            })();

            const viewerEmail = ctx.auth?.user.email.toLowerCase();
            const recipientId = ctx.auth && viewerEmail === email ? ctx.auth.user.id : null;
            // The recipient's roles as they are now, not as invited: they may have changed since.
            const membership = recipientId
                ? await ctx.prisma.organizationUser.findUnique({
                      where: {
                          organizationId_userId: {
                              organizationId: invitation.organizationId,
                              userId: recipientId,
                          },
                      },
                      select: { role: true },
                  })
                : null;
            const viewer = !viewerEmail
                ? ({ kind: "anonymous" } as const)
                : recipientId
                  ? ({
                        kind: "recipient",
                        canOpenOrganization:
                            membership != null &&
                            canOpenOrganizationScope(parseStoredRoles(membership.role)),
                    } as const)
                  : ({ kind: "other", email: viewerEmail } as const);

            const account = await ctx.prisma.user.findUnique({
                where: { email },
                select: { id: true },
            });

            return {
                state,
                organization: invitation.organization,
                inviterName: invitation.inviter.name,
                email,
                personName: invitation.person?.name ?? null,
                hasAccount: account != null,
                viewer,
            };
        }),

    /**
     * Lists every invitation ever sent by the organization, any status — the admin invitations
     * table shows the full history (pending/accepted/rejected/canceled), not just what's pending.
     */
    listInvitations: organizationProcedure({ invitation: ["view"] })
        .output(z.array(OrganizationInvitationData.schema))
        .query(async ({ ctx }) => {
            const invitations = await ctx.prisma.organizationInvitation.findMany({
                where: { organizationId: ctx.organizationId },
                orderBy: { createdAt: "desc" },
            });

            return invitations.map(OrganizationInvitationData.fromRecord);
        }),

    /**
     * A team's pending invitations, newest first, including those past their expiry (team
     * admin's Invitations page).
     * @throws TRPCError(NOT_FOUND) if the team isn't in the organization.
     */
    listTeamInvitations: organizationProcedure({ member: ["update"] })
        .input(z.object({ teamId: TeamId.schema }))
        .output(z.array(OrganizationInvitationData.schema))
        .query(async ({ ctx, input }) => {
            return await TeamInvitations.listPendingForTeam(ctx, input.teamId);
        }),

    /**
     * Sends one of a team's pending invitations again, keeping its roles. An unexpired one keeps
     * its id and gets a fresh expiry. One past its expiry is replaced: Better Auth treats an
     * expired invitation as gone, so a new one is sent first (with the same checks as a new
     * invite), and only then is the old one cancelled, so a refused send leaves it as it was.
     * @throws TRPCError(NOT_FOUND) if it isn't a pending invitation for this team.
     * @throws TRPCError(CONFLICT) if the team isn't Active, or (for an expired invitation) the
     * address has since joined the organization or been sent another invitation.
     */
    resendTeamInvitation: organizationProcedure({ member: ["update"] })
        .input(z.object({ teamId: TeamId.schema, invitationId: InvitationId.schema }))
        .output(z.void())
        .mutation(async ({ ctx, input }) => {
            const invitation = await TeamInvitations.requirePendingById(
                ctx,
                input.teamId,
                input.invitationId,
            );
            const headers = await ctx.getHeaders();
            // An invitation with no recognisable role falls back to Member, as resending did before.
            const stored = OrganizationRole.parseStored(invitation.role ?? "");
            const roles: OrganizationRole[] = stored.length > 0 ? stored : ["member"];

            if (invitation.expiresAt.getTime() > Date.now()) {
                await TeamInvitations.requireActiveTeam(ctx, input.teamId);
                await sendTeamInvitation({
                    headers,
                    organizationId: ctx.organizationId,
                    teamId: input.teamId,
                    email: invitation.email,
                    roles,
                    resend: true,
                });
                await ctx.logEvent({
                    action: "Update",
                    objectType: "OrganizationInvitation",
                    objectId: invitation.id,
                    changes: [],
                    description: `Resent the invitation for ${invitation.email} to join the team`,
                    refs: teamRefs(input.teamId),
                });
                return;
            }

            const invitee = await TeamInvitations.resolveInvitee(
                ctx,
                input.teamId,
                invitation.email,
            );
            if (invitee.kind === "member") {
                throw new TRPCError({
                    code: "CONFLICT",
                    message: `${invitation.email} has joined the organisation since. Revoke this invitation and use Invite to give them access.`,
                });
            }

            const sent = await sendTeamInvitation({
                headers,
                organizationId: ctx.organizationId,
                teamId: input.teamId,
                email: invitation.email,
                roles,
                resend: false,
            });
            await ctx.logEvent({
                action: "Create",
                objectType: "OrganizationInvitation",
                objectId: sent.id,
                changes: [],
                description: `Invited ${invitation.email} to join the team again, as ${OrganizationRole.serialize(roles)}, replacing expired invitation ${invitation.id}`,
                refs: teamRefs(input.teamId),
            });

            await auth.api.cancelInvitation({ headers, body: { invitationId: invitation.id } });
            await ctx.logEvent({
                action: "Revoke",
                objectType: "OrganizationInvitation",
                objectId: invitation.id,
                changes: [],
                description: `Revoked the expired invitation for ${invitation.email}, replaced by ${sent.id}`,
                refs: teamRefs(input.teamId),
            });
        }),

    /**
     * Creates an account for the address an invitation was sent to, already verified, and signs
     * the new user in.
     *
     * Reaching the landing page proves the person controls the mailbox the invitation went to, so
     * the usual emailed verification code would only repeat that proof. The email is taken from
     * the invitation, never from the caller, so the exemption cannot be pointed at an address the
     * invitation wasn't sent to. The invitation id is the credential; it must be pending and
     * unexpired, and an existing account for the address is refused (sign in instead) so this can
     * never touch or take over one.
     *
     * Does not accept the invitation — the caller is returned to the landing page to do that.
     *
     * @param ctx The unauthenticated context.
     * @param input The invitation id, and the new account's name and password.
     * @throws TRPCError(BAD_REQUEST) if the caller is already signed in.
     * @throws TRPCError(NOT_FOUND) if the invitation is not pending or has expired.
     * @throws TRPCError(CONFLICT) if an account already exists for the invited address.
     */
    signUp: publicProcedure
        .input(
            z.object({
                invitationId: InvitationId.schema,
                name: z.string().trim().min(2, "Name is required."),
                password: PasswordSchema,
            }),
        )
        .output(z.object({ userId: UserId.schema }))
        .mutation(async ({ ctx, input }) => {
            if (ctx.auth)
                throw new TRPCError({
                    code: "BAD_REQUEST",
                    message: "You are already signed in. Sign out to create a new account.",
                });

            const invitation = await ctx.prisma.organizationInvitation.findFirst({
                where: {
                    id: input.invitationId,
                    status: "pending",
                    expiresAt: { gt: new Date() },
                },
                include: { organization: { select: { name: true } } },
            });

            if (!invitation)
                throw new TRPCError({
                    code: "NOT_FOUND",
                    message: "Invitation not found, expired, or already answered.",
                });

            const email = invitation.email.toLowerCase();

            // Checked here rather than left to Better Auth, which answers a duplicate sign-up
            // with a deliberately generic success.
            const existing = await ctx.prisma.user.findUnique({
                where: { email },
                select: { id: true },
            });
            if (existing)
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "An account already exists for this email address. Sign in instead.",
                });

            const headers = await ctx.getHeaders();

            const { user } = await withoutVerificationOtpEmail(() =>
                auth.api.signUpEmail({
                    body: { name: input.name, email, password: input.password },
                    headers,
                }),
            );
            const userId = UserId.schema.parse(user.id);

            /*
             * With `requireEmailVerification`, Better Auth answers a duplicate sign-up with a
             * synthetic user whose id was never written. The pre-check above makes that rare, but
             * a concurrent sign-up for the same address can slip past it — so confirm the row is
             * real before touching it, and report the same friendly conflict rather than an opaque
             * failure from the update below.
             */
            const created = await ctx.prisma.user.findUnique({
                where: { id: userId },
                select: { id: true },
            });
            if (!created)
                throw new TRPCError({
                    code: "CONFLICT",
                    message: "An account already exists for this email address. Sign in instead.",
                });

            /*
             * From here the account exists but is unverified until the transaction below commits.
             * If anything after this point fails, a retry hits the CONFLICT check at the top, and
             * signing in is refused for want of verification — recovering means going through the
             * normal sign-in flow, which re-sends the verification code.
             *
             * `logEvent` isn't available on a public procedure — there is no session to attribute
             * it to yet — so this goes straight through `recordLogEntry`, the same single writer
             * `logEvent` delegates to. The new user is both owner and actor.
             */
            await ctx.prisma.$transaction([
                ctx.prisma.user.update({ where: { id: userId }, data: { emailVerified: true } }),
                recordLogEntry(
                    {
                        scope: "user",
                        ownerId: userId,
                        actor: { userId },
                        actorLabel: formatActorLabel(user.name, email),
                        action: "Create",
                        objectType: "User",
                        objectId: userId,
                        description: `Created an account from an invitation to join ${invitation.organization.name} (${invitation.organizationId}); the address was verified by the invitation link.`,
                    },
                    ctx.prisma,
                ),
            ]);

            // Better Auth won't sign in an unverified account, so this has to follow the update.
            await auth.api.signInEmail({ body: { email, password: input.password }, headers });

            return { userId };
        }),
});

/** A team invitation's log entries also show on the team's timeline. */
function teamRefs(teamId: TeamId): LogEntryRef[] {
    return [{ objectType: "Team", objectId: teamId, role: "context" }];
}

/**
 * Invite `email` to the organization with `roles`, naming the team whose access accepting it
 * grants (`teamId` is an `additionalField` in `src/server/auth.ts`). With `resend`, refreshes the
 * address's pending invitation instead.
 */
async function sendTeamInvitation(args: {
    headers: Headers;
    organizationId: string;
    teamId: TeamId;
    email: string;
    roles: OrganizationRole[];
    resend: boolean;
}): Promise<{ id: string }> {
    return await auth.api.createInvitation({
        headers: args.headers,
        body: {
            email: args.email,
            role: args.roles,
            organizationId: args.organizationId,
            teamId: args.teamId,
            resend: args.resend,
        },
    });
}
