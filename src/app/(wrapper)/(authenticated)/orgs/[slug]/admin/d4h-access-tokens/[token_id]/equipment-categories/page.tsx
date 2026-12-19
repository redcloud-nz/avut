/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Eagle } from "@/components/blocks/eagle";
import { Saratoga } from "@/components/blocks/saratoga";
import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { env } from "@/lib/env";
import { route } from "@/lib/routes";
import { D4HEquipmentCategory } from "@/lib/schemas/d4h/equipment-category";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import {
    d4hApiCacheTag,
    D4HCredentialRef,
    getOrganizationD4HAccessToken,
    resolveD4HCredential,
    toD4HCredentialRef,
} from "@/server/d4h-access-token";
import { getD4HFetchClient, getD4HTokenMetadata } from "@/server/d4h-api/client";
import { requireOrganizationWith } from "@/server/organization-access";

async function fetchEquipmentCategories(ref: D4HCredentialRef) {
    "use cache";
    cacheLife("hours");
    cacheTag(d4hApiCacheTag(ref.credentialId));

    const fetchClient = getD4HFetchClient(await resolveD4HCredential(ref));

    const { d4HTeams } = await getD4HTokenMetadata(ref);

    const items = (
        await Promise.all(
            d4HTeams.map(async (team) => {
                const { data } = await fetchClient.GET(
                    "/v3/{context}/{contextId}/equipment-categories",
                    {
                        params: {
                            path: {
                                context: "team",
                                contextId: team.id,
                            },
                        },
                    },
                );

                return (data as { results: { id: string }[] }).results;
            }),
        )
    ).flat();

    return items;
}

type Props = PageProps<`/orgs/[slug]/admin/d4h-access-tokens/[token_id]/equipment-categories`>;

export const instant = true;

export default function Admin_D4HAccessToken_EquipmentCategories_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton breadcrumbs={2} />}>
                <Admin_D4HAccessToken_EquipmentCategories_Loader {...props} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * DEVELOPMENT ONLY PAGE
 */
async function Admin_D4HAccessToken_EquipmentCategories_Loader(props: Props) {
    if (!env.isDevelopment()) notFound();

    const { slug, token_id } = await props.params;
    const { organization } = await requireOrganizationWith(slug, { organization: ["update"] });

    const accessToken = await getOrganizationD4HAccessToken({
        tokenId: ProviderCredentialId.parse(token_id) ?? notFound(),
        organizationId: organization.id,
    });

    if (!accessToken) notFound();

    const fetched = await fetchEquipmentCategories(toD4HCredentialRef(accessToken));

    const categories = fetched.map((category) => ({
        raw: category,
        parsed: D4HEquipmentCategory.schema.safeParse(category),
    }));

    const successCount = categories.filter((i) => i.parsed.success).length;

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "D4H Access Tokens",
                        href: route("/orgs/[slug]/admin/d4h-access-tokens", { slug }),
                    },
                    {
                        label: accessToken.label || accessToken.id,
                        href: route("/orgs/[slug]/admin/d4h-access-tokens/[token_id]", {
                            slug,
                            token_id,
                        }),
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title>
                    Equipment Categories ({successCount} of {categories.length})
                </Saratoga.Title>
            </Saratoga.Header>
            {categories.map((item) => (
                <Eagle.Section key={item.raw.id}>
                    <Eagle.Title>{item.raw.id}</Eagle.Title>
                    <Eagle.Content raw={item.raw} parsed={item.parsed} />
                </Eagle.Section>
            ))}
        </Saratoga.Root>
    );
}
