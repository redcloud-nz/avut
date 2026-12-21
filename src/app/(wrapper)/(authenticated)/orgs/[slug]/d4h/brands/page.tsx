/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h/brands
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HModule_Brands_List } from "@/modules/d4h/components/catalogue/brands-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h/brands">;

export const instant = true;

export const metadata: Metadata = { title: `Equipment Brands ${TITLE_SEPARATOR} D4H` };

export default function D4HModule_Brands_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="Equipment Brands" />}>
                    <BrandsLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function BrandsLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.d4hApi.listEquipmentBrands.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listEquipmentModels.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HModule_Brands_List />
        </HydrateClient>
    );
}
