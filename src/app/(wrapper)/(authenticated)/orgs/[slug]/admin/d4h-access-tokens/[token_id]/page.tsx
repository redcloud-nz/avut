/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/d4h-access-tokens/[token_id]
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { AdminModule_D4HAccessToken_Content } from "@/modules/org-admin/components/d4h-access-tokens/access-token-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<`/orgs/[slug]/admin/d4h-access-tokens/[token_id]`>;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, token_id } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    const tokenId = ProviderCredentialId.schema.parse(token_id);
    const accessToken = await fetchQuery(
        trpc.d4hAccessTokens.getOrganizationAccessToken.queryOptions({
            organizationId: organization.id,
            tokenId,
        }),
    );

    return { title: accessToken.label || `Access Token: ${accessToken.id}` };
}

export default async function AdminModule_D4HAccessToken_Page(props: Props) {
    const { slug, token_id } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    const tokenId = ProviderCredentialId.schema.parse(token_id);

    prefetch(
        trpc.d4hAccessTokens.getOrganizationAccessToken.queryOptions({
            organizationId: organization.id,
            tokenId,
        }),
    );

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <AdminModule_D4HAccessToken_Content tokenId={tokenId} />
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}
