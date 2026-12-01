/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/bundles/[bundle_id]
 */

import { Metadata } from "next";
import { connection } from "next/server";

import { TRPCError } from "@trpc/server";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { D4HI3Module_Bundle_Content } from "@/modules/d4h-i3/components/bundles/bundle-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/bundles/[bundle_id]">;

const FALLBACK_TITLE = `Bundle ${TITLE_SEPARATOR} D4H I3`;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, bundle_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h } = await getTeamBySlug(slug);
    if (!d4h) return {};

    // D4H I3 off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return { title: FALLBACK_TITLE };

    const bundleId = I3BundleId.schema.parse(bundle_id);

    try {
        const { bundle } = await fetchQuery(
            trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }),
        );
        // The team layout's title template adds the team's name.
        return { title: `${bundle.name} ${TITLE_SEPARATOR} D4H I3` };
    } catch (error) {
        // No permission or no such bundle: keep a usable title, and let the page explain.
        if (error instanceof TRPCError) return { title: FALLBACK_TITLE };
        throw error;
    }
}

/**
 * A bundle, read-only, with a card linking to its comparison with the team's linked D4H team.
 * It reads no D4H data, so it works without a D4H token.
 */
export default async function Team_D4HI3_Bundle_Page(props: Props) {
    const { slug, bundle_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const bundleId = I3BundleId.schema.parse(bundle_id);

    prefetch(trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_Bundle_Content bundleId={bundleId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
