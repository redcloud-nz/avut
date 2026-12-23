/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-nag/opt-outs
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNag_OptOuts_List } from "@/modules/d4h-nag/components/opt-outs-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-nag/opt-outs">;

export const instant = true;

export const metadata = {
    title: `Opt-outs ${TITLE_SEPARATOR} D4H Attendance Reminders`,
};

export default function D4HNag_OptOuts_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Opt-outs" actions={1} />}>
                <OptOutsLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function OptOutsLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;

    // As on the rules page, nothing renders for an org that can't use the module.
    if (!(await isOrganizationModuleUsable(slug, "d4h-nag"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.d4hNag.listOptOuts.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HNag_OptOuts_List />
        </HydrateClient>
    );
}
