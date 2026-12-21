/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-nag
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HNag_Rules_List } from "@/modules/d4h-nag/components/rules-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-nag">;

export const instant = true;

export const metadata = {
    title: `Rules ${TITLE_SEPARATOR} D4H Attendance Reminders`,
};

export default function D4HNag_Rules_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaList_Skeleton title="Rules" actions={1} />}>
                    <RulesLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function RulesLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;

    // The layout's `OrganizationModuleGate` renders beside the page and refuses an org that can't
    // use the module only once the browser knows, so the page renders nothing (and fetches
    // nothing) for one meanwhile.
    if (!(await isOrganizationModuleUsable(slug, "d4h-nag"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.d4hNag.listRules.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HNag_Rules_List />
        </HydrateClient>
    );
}
