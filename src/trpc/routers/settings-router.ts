/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import { D4HServerCode } from "@/lib/d4h-servers";
import {
    OrganizationSettings,
    OrganizationSettingsSlices,
} from "@/lib/schemas/organization-settings";
import { UserSettings, UserSettingsSlices } from "@/lib/schemas/user-settings";
import { revalidateOrganizationSettings } from "@/server/cache/organization-settings-revalidate";
import {
    getUserSettings,
    revalidateUserSettings,
    writeUserSettingsSlice,
} from "@/server/cache/user-settings";
import * as OrgSettings from "@/server/services/organization-settings";
import { hasExplicitUserTimeZone } from "@/server/user-settings-store";

import { authenticatedProcedure, createTrpcRouter, organizationProcedure } from "../init";

export const settingsRouter = createTrpcRouter({
    /**
     * Get the organization settings for a given organization.
     *
     * `allowSystemAdmin` lets a site-wide administrator read the settings of an organization
     * they are not a member of, which is what the system-administration organization screens
     * need — previously a separate `systemAdmin.getOrganizationSettings` procedure, now called
     * directly by those screens instead of through a dedicated system-admin router.
     *
     * Reads uncached, through the injected `ctx.prisma`, rather than the `"use cache"`-backed
     * `getOrganizationSettings` in `@/server/cache/organization-settings` (used elsewhere by
     * Server Components) — that helper closes over the real `@/server/prisma` singleton instead
     * of taking a client, which is exactly what `.claude/rules/testing.md` says a router must
     * not depend on: it would silently ignore a test's mock `ctx.prisma` and hit the real
     * database. It still resolves identically for a config-less organization (the normal
     * org-creation path seeds no rows) and a fully materialised one (`organizations.createOrganization`
     * seeds every default leaf), since both fall back to `OrganizationSettings.default()`.
     *
     * @param ctx The authenticated context.
     * @returns The organization settings object.
     */
    getOrganizationSettings: organizationProcedure({}, { allowSystemAdmin: true })
        .output(OrganizationSettings.schema)
        .query(async ({ ctx }) => {
            return await OrgSettings.read(ctx.prisma, ctx.organizationId);
        }),

    /**
     * Get the settings for the current (authenticated) user.
     *
     * @param ctx The authenticated context.
     * @returns The user's settings object.
     */
    getUserSettings: authenticatedProcedure.output(UserSettings.schema).query(async ({ ctx }) => {
        return await getUserSettings(ctx.userId);
    }),

    /**
     * Whether the current user has ever explicitly saved a `display.timeZone` preference.
     *
     * Uncached and read straight off `ctx.prisma` — a single indexed lookup, and caching a
     * boolean the client only checks once per session isn't worth a cache tag. See
     * `hasExplicitUserTimeZone`'s docstring for why this is a row-existence check rather than a
     * value comparison against the default.
     *
     * @param ctx The authenticated context.
     * @returns `true` once a `display.timeZone` row exists for this user.
     */
    hasUserTimeZonePreference: authenticatedProcedure.output(z.boolean()).query(async ({ ctx }) => {
        return await hasExplicitUserTimeZone(ctx.prisma, ctx.userId);
    }),

    /**
     * Apply a patch to one slice of an organization's settings.
     *
     * A card sends only the fields of its own group that changed, and the patch is merged onto
     * the settings as they stand in the database — so two admins saving different cards at the
     * same time no longer overwrite each other with a stale snapshot of the whole tree. The
     * merged group is re-parsed in full, so invariants within a slice still hold.
     *
     * `allowSystemAdmin` lets a site-wide administrator write the settings of an organization
     * they are not a member of — the system-administration organization screens call this
     * procedure directly rather than through a dedicated system-admin router, so the audit
     * entry lands in the target organization's log either way, attributed to the acting user,
     * with no `description` distinguishing the two paths.
     *
     * @param ctx The authenticated context.
     * @param input `update` names the slice to patch and the changed fields of it. It is
     *     nested rather than flat because tRPC can only merge object inputs, and this one is a
     *     discriminated union over the slices.
     * @returns The organization's settings as they stand after the write.
     */
    updateOrganizationSettingsSlice: organizationProcedure(
        { organization: ["update"] },
        { allowSystemAdmin: true },
    )
        .input(
            z.object({
                // The stored schema accepts the dev-only `demo` server (the demo seed writes it),
                // but a person may never pick it as the default.
                update: OrganizationSettingsSlices.input.refine(
                    (update) =>
                        update.slice !== "integrations.d4h" ||
                        update.patch.defaultServer === undefined ||
                        D4HServerCode.selectableSchema.safeParse(update.patch.defaultServer)
                            .success,
                    { message: "Choose a D4H server", path: ["patch", "defaultServer"] },
                ),
            }),
        )
        .output(OrganizationSettings.schema)
        .mutation(async ({ ctx, input }) => {
            const settings = await OrgSettings.writeSlice(
                ctx.prisma,
                ctx.organizationId,
                OrganizationSettingsSlices.pathOf(input.update.slice),
                input.update.patch,
                (changes) =>
                    ctx.logEvent({
                        action: "Update",
                        objectType: "OrganizationSettings",
                        objectId: ctx.organizationId,
                        changes,
                        description: `Updated ${input.update.slice} settings`,
                    }),
            );

            await revalidateOrganizationSettings(ctx.organizationId);

            return settings;
        }),

    /**
     * Apply a patch to one slice of the current (authenticated) user's settings.
     *
     * See `updateOrganizationSettingsSlice` — this is the same mechanism over the user tree.
     *
     * @param ctx The authenticated context.
     * @param input `update` names the slice to patch and the changed fields of it. It is
     *     nested rather than flat because tRPC can only merge object inputs, and this one is a
     *     discriminated union over the slices.
     * @returns The user's settings as they stand after the write.
     */
    updateUserSettingsSlice: authenticatedProcedure
        .input(z.object({ update: UserSettingsSlices.input }))
        .output(UserSettings.schema)
        .mutation(async ({ ctx, input }) => {
            const settings = await writeUserSettingsSlice(
                ctx.prisma,
                ctx.userId,
                UserSettingsSlices.pathOf(input.update.slice),
                input.update.patch,
                (changes) =>
                    ctx.logEvent({
                        action: "Update",
                        objectType: "UserSettings",
                        objectId: ctx.userId,
                        changes,
                        description: `Updated ${input.update.slice} settings`,
                    }),
            );

            await revalidateUserSettings(ctx.userId);

            return settings;
        }),
});
