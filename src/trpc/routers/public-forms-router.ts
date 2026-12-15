/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { checkBotId } from "botid/server";
import * as z from "zod";

import { TRPCError } from "@trpc/server";

import {
    I3AuditHeldItem,
    I3AuditResponseData,
    I3AuditTemplate,
    i3AuditTokenSchema,
} from "@/lib/schemas/i3-audit";
import { JacketInterestRow, JacketInterestSubmission } from "@/lib/schemas/jacket-interest";
import * as I3AuditPublic from "@/server/services/i3-audit-public";
import * as PublicForms from "@/server/services/public-forms";

import { createTrpcRouter, organizationProcedure, publicProcedure } from "../init";

/**
 * Refuse a request BotID judges a bot's.
 * @throws TRPCError(FORBIDDEN) if it does.
 */
async function assertNotBot(): Promise<void> {
    const verification = await checkBotId();
    if (verification.isBot) {
        throw new TRPCError({
            code: "FORBIDDEN",
            message: "Your answer couldn't be accepted. Please try again in a browser.",
        });
    }
}

/**
 * What an anonymous caller may read through an I3 audit link, and nothing more: an object schema
 * strips any field a later change adds to the service's result.
 */
const I3AuditByTokenOutput = z.discriminatedUnion("state", [
    z.object({ state: z.literal("not-found") }),
    z.object({
        state: z.literal("ok"),
        subject: z.object({
            memberName: z.string(),
            teamName: z.string(),
            bundleName: z.string(),
            requestedBy: z.string(),
        }),
        templates: z.array(I3AuditTemplate),
        heldItems: z.array(I3AuditHeldItem),
        formData: I3AuditResponseData,
        formStatus: z.enum(["Draft", "Submitted"]),
        submittedData: I3AuditResponseData.nullable(),
        submittedAt: z.date().nullable(),
        expiresAt: z.date(),
    }),
]) satisfies z.ZodType<I3AuditPublic.I3AuditByToken>;

/** An I3 audit link: the organisation's slug from the URL, and the link token. */
const i3AuditTokenInput = z.object({ slug: z.string(), token: i3AuditTokenSchema });
const i3AuditAnswerInput = i3AuditTokenInput.extend({ formData: I3AuditResponseData });

/**
 * Forms anyone with the link can answer without an account (`/forms/*`, `src/lib/public-forms.ts`).
 * Answers are stored as Submitted `FormInstance`s in the form's organisation; its admins read
 * them back. Submits are checked with Vercel BotID: the paths are tagged on the client in
 * `src/instrumentation-client.ts` (`PUBLIC_FORM_BOT_PROTECTED_PATHS`).
 *
 * The I3 audit's procedures (`…I3Audit…ByToken`) are reached through a per-member emailed link
 * instead (`/forms/<org slug>/d4h-i3-self-audit/<token>`): the token finds the request, and the
 * slug must be its organisation's (`src/server/services/i3-audit-public.ts`). Unknown, replaced
 * and expired tokens, and a slug that isn't the token's organisation's, all read as `not-found`,
 * and the writes refuse them with NOT_FOUND "This link has expired or isn't valid."
 */
export const publicFormsRouter = createTrpcRouter({
    /**
     * The member's I3 audit form for a link token: `{ state: "not-found" }`, or who it's for, what
     * they're asked and their answers so far. Reads only: opening the link changes nothing.
     */
    getI3AuditByToken: publicProcedure
        .input(i3AuditTokenInput)
        .output(I3AuditByTokenOutput)
        .query(async ({ ctx, input: { slug, token } }) => {
            return await I3AuditPublic.getI3AuditByToken(ctx, { slug, token });
        }),

    /**
     * Every answer to the soft shell jacket form in the organisation, oldest first. Org admins.
     */
    listJacketInterest: organizationProcedure({ organization: ["update"] })
        .output(z.array(JacketInterestRow))
        .query(async ({ ctx }) => {
            return await PublicForms.listJacketInterest(ctx);
        }),

    /**
     * Record that the member opened their I3 audit form (`openedAt`, if unset). Idempotent.
     * @throws TRPCError(NOT_FOUND) if the link has expired or isn't valid.
     */
    openI3AuditByToken: publicProcedure
        .input(i3AuditTokenInput)
        .mutation(async ({ ctx, input: { slug, token } }) => {
            await I3AuditPublic.openI3AuditByToken(ctx, { slug, token });
            return { opened: true as const };
        }),

    /**
     * Send a submitted I3 audit back to Draft, so the member can change their answers. The last
     * submitted answers stand until they submit again.
     * @throws TRPCError(NOT_FOUND) if the link has expired or isn't valid.
     */
    reopenI3AuditByToken: publicProcedure
        .input(i3AuditTokenInput)
        .mutation(async ({ ctx, input: { slug, token } }) => {
            await I3AuditPublic.reopenI3AuditByToken(ctx, { slug, token });
            return { reopened: true as const };
        }),

    /**
     * Autosave the member's I3 audit answers. Not checked with BotID: it fires often, and the
     * token already gates it.
     * @throws TRPCError(NOT_FOUND) if the link has expired or isn't valid.
     * @throws TRPCError(CONFLICT) if the form has been submitted.
     */
    saveI3AuditDraftByToken: publicProcedure
        .input(i3AuditAnswerInput)
        .mutation(async ({ ctx, input: { slug, token, formData } }) => {
            await I3AuditPublic.saveI3AuditDraftByToken(ctx, { slug, token }, formData);
            return { saved: true as const };
        }),

    /**
     * Submit the member's I3 audit answers.
     * @throws TRPCError(FORBIDDEN) if BotID judges the request a bot's.
     * @throws TRPCError(NOT_FOUND) if the link has expired or isn't valid.
     * @throws TRPCError(BAD_REQUEST) if something the form asks is unanswered.
     * @throws TRPCError(CONFLICT) if the form has already been submitted.
     */
    submitI3AuditByToken: publicProcedure
        .input(i3AuditAnswerInput)
        .mutation(async ({ ctx, input: { slug, token, formData } }) => {
            await assertNotBot();
            await I3AuditPublic.submitI3AuditByToken(ctx, { slug, token }, formData);
            return { submitted: true as const };
        }),

    /**
     * Store one answer to the soft shell jacket form.
     * @throws TRPCError(FORBIDDEN) if BotID judges the request a bot's.
     * @throws TRPCError(PRECONDITION_FAILED) if the form's organisation doesn't exist.
     */
    submitJacketInterest: publicProcedure
        .input(JacketInterestSubmission)
        .mutation(async ({ ctx, input }) => {
            await assertNotBot();
            await PublicForms.submitJacketInterest(ctx, input);
            return { stored: true as const };
        }),
});
