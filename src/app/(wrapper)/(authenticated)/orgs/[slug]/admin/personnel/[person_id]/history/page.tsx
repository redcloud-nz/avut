/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/personnel/[person_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { PersonId } from "@/lib/schemas/person";
import { AdminModule_PersonHistory_Content } from "@/modules/org-admin/components/personnel/person-history-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/admin/personnel/[person_id]/history`>;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, person_id } = await props.params;
    const personId = PersonId.parse(person_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const person = await fetchQuery(
        trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
    );

    return {
        title: `${person.name} History ${TITLE_SEPARATOR} Personnel`,
    };
}

export default function AdminModule_PersonHistory_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Person History" breadcrumbs={2} />}>
                <PersonHistoryLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function PersonHistoryLoader({ params }: Pick<Props, "params">) {
    const { slug, person_id } = await params;
    const personId = PersonId.parse(person_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
    );
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listObjectHistory.infiniteQueryOptions(
            { organizationId: organization.id, objectType: "Person", objectId: personId },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <AdminModule_PersonHistory_Content personId={personId} />
        </HydrateClient>
    );
}
