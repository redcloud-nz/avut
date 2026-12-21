/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/bundles/[bundle_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { D4HI3Module_Bundle_Content } from "@/modules/d4h-i3/components/bundles/bundle-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/bundles/[bundle_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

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

    const bundleId = I3BundleId.parse(bundle_id) ?? notFound();

    const { bundle } = await fetchQuery(
        trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }),
    );
    // `fetchQuery` turns a missing or forbidden record into the 404/403 page.
    // The team layout's title template adds the team's name.
    return { title: `${bundle.name} ${TITLE_SEPARATOR} D4H I3` };
}

/**
 * A bundle, read-only, with a card linking to its comparison with the team's linked D4H team.
 * It reads no D4H data beyond optional extras, so it works without a D4H token.
 */
export default function Team_D4HI3_Bundle_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={1} />}>
                    <BundleLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function BundleLoader({ params }: Pick<Props, "params">) {
    const { slug, bundle_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const bundleId = I3BundleId.parse(bundle_id) ?? notFound();

    await fetchQuery(
        trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_Bundle_Content bundleId={bundleId} />
        </HydrateClient>
    );
}
