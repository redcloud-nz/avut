/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/d4h-access-tokens/[token_id]/history
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { AdminModule_D4HAccessTokenHistory_Content } from "@/modules/org-admin/components/d4h-access-tokens/access-token-history-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/admin/d4h-access-tokens/[token_id]/history`>;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, token_id } = await props.params;
    const tokenId = ProviderCredentialId.parse(token_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const accessToken = await fetchQuery(
        trpc.d4hAccessTokens.getOrganizationAccessToken.queryOptions({
            organizationId: organization.id,
            tokenId,
        }),
    );

    const tokenLabel = accessToken.label || `Access Token: ${accessToken.id}`;
    return {
        title: `${tokenLabel} History ${TITLE_SEPARATOR} D4H Access Tokens`,
    };
}

export default function AdminModule_D4HAccessTokenHistory_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaList_Skeleton title="D4H Access Token History" breadcrumbs={2} />
                }
            >
                <AccessTokenHistoryLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AccessTokenHistoryLoader({ params }: Pick<Props, "params">) {
    const { slug, token_id } = await params;
    const tokenId = ProviderCredentialId.parse(token_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.d4hAccessTokens.getOrganizationAccessToken.queryOptions({
            organizationId: organization.id,
            tokenId,
        }),
    );
    // Same input as `ObjectHistory`'s client query (no `limit`), so the keys match.
    prefetchInfinite(
        trpc.history.listObjectHistory.infiniteQueryOptions(
            { organizationId: organization.id, objectType: "D4HAccessToken", objectId: tokenId },
            { getNextPageParam: (page) => page.nextCursor ?? undefined },
        ),
    );

    return (
        <HydrateClient>
            <AdminModule_D4HAccessTokenHistory_Content tokenId={tokenId} />
        </HydrateClient>
    );
}
