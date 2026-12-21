/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/bundles/[bundle_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { D4HI3Module_Bundle_Content } from "@/modules/d4h-i3/components/bundles/bundle-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/bundles/[bundle_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, bundle_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const bundleId = I3BundleId.parse(bundle_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const { bundle } = await fetchQuery(
        trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }),
    );

    return { title: `${bundle.name} ${TITLE_SEPARATOR} I3 Bundles` };
}

// A server page, so the `?action=` dialogs on this page don't remount it (#76). It reads no D4H
// data, so it works for an organization with no D4H token.
export default function D4HI3Module_Bundle_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={0} />}>
                    <BundleLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function BundleLoader({ params }: Pick<Props, "params">) {
    const { slug, bundle_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const bundleId = I3BundleId.parse(bundle_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.i3Bundles.getBundle.queryOptions({ organizationId: organization.id, bundleId }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_Bundle_Content bundleId={bundleId} />
        </HydrateClient>
    );
}
