/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/forms/issue-items
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { I3IssueItemsForm } from "@/lib/forms";
import { D4HI3Module_IssueItems_FormInstanceList } from "@/modules/d4h-i3/components/issue-items-form-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/forms/issue-items">;

export const instant = true;

export default function D4HI3Module_Issue_FormInstanceList_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Issue Items" actions={1} />}>
                <FormInstanceListLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function FormInstanceListLoader({
    params,
    searchParams,
}: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const { tab } = await searchParams;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.forms.listDraftFormInstances.queryOptions({
            organizationId: organization.id,
            formKey: I3IssueItemsForm.formKey,
        }),
    );
    // Only for the tab that shows it. Same input as the Submitted list's client query (no
    // `limit`), so the keys match.
    if (tab === "submitted") {
        prefetchInfinite(
            trpc.forms.listSubmittedFormInstances.infiniteQueryOptions(
                { organizationId: organization.id, formKey: I3IssueItemsForm.formKey },
                { getNextPageParam: (page) => page.nextCursor ?? undefined },
            ),
        );
    }

    return (
        <HydrateClient>
            <D4HI3Module_IssueItems_FormInstanceList />
        </HydrateClient>
    );
}
