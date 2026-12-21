/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/bundles
 */

import { Suspense } from "react";

import { Saratoga } from "@/components/blocks/saratoga";
import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { Protect } from "@/components/protect";
import { D4HI3Module_BundleList } from "@/modules/d4h-i3/components/bundles/bundles-list";
import { D4HI3Module_CreateBundle_Dialog } from "@/modules/d4h-i3/components/bundles/create-bundle";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/bundles">;

export const instant = true;

export const metadata = {
    title: "I3 Bundles",
};

export default function D4HI3Module_BundleList_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="I3 Bundles" actions={1} />}>
                    <BundlesLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function BundlesLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.i3Bundles.listBundles.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <Saratoga.Root>
                <Saratoga.Header>
                    <Saratoga.Title>I3 Bundles</Saratoga.Title>
                    <Saratoga.Actions>
                        <Protect permissions={{ i3Bundle: ["create"] }}>
                            <D4HI3Module_CreateBundle_Dialog />
                        </Protect>
                    </Saratoga.Actions>
                </Saratoga.Header>
                <D4HI3Module_BundleList />
            </Saratoga.Root>
        </HydrateClient>
    );
}
