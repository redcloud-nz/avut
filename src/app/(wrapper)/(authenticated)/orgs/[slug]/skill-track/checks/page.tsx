/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/checks
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import SkillTrack_ChecksList from "@/modules/skill-track/components/checks-list";
import {
    checkSearchInput,
    loadCheckSearchParams,
} from "@/modules/skill-track/lib/check-search-params";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/skill-track/checks">;

export const instant = true;

export const metadata = {
    title: "Skill Checks",
};

export default function SkillTrack_Checks_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Skill Checks" actions={1} />}>
                <ChecksLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function ChecksLoader({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;
    const organization = await getOrganizationBySlug(slug);
    const searchState = await loadCheckSearchParams(searchParams);

    prefetch(
        trpc.skillChecks.searchChecks.queryOptions(checkSearchInput(organization.id, searchState)),
    );

    return (
        <HydrateClient>
            <SkillTrack_ChecksList />
        </HydrateClient>
    );
}
