/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/d4h-access-tokens/[token_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { AdminModule_D4HAccessToken_Content } from "@/modules/org-admin/components/d4h-access-tokens/access-token-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/admin/d4h-access-tokens/[token_id]`>;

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

    return { title: accessToken.label || `Access Token: ${accessToken.id}` };
}

export default function AdminModule_D4HAccessToken_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton />}>
                    <AccessTokenLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

async function AccessTokenLoader({ params }: Pick<Props, "params">) {
    const { slug, token_id } = await params;
    const tokenId = ProviderCredentialId.parse(token_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    await fetchQuery(
        trpc.d4hAccessTokens.getOrganizationAccessToken.queryOptions({
            organizationId: organization.id,
            tokenId,
        }),
    );

    return (
        <HydrateClient>
            <AdminModule_D4HAccessToken_Content tokenId={tokenId} />
        </HydrateClient>
    );
}
