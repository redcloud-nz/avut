/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin/d4h-access-tokens/[token_id]/whoami
 */

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Eagle } from "@/components/blocks/eagle";
import { Saratoga } from "@/components/blocks/saratoga";
import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { env } from "@/lib/env";
import { route } from "@/lib/routes";
import { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { D4HWhoami } from "@/lib/schemas/d4h/whoami";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { getOrganizationD4HAccessToken } from "@/server/d4h-access-token";
import { getD4HFetchClient } from "@/server/d4h-api/client";
import { requireOrganizationWith } from "@/server/organization-access";

async function fetchWhoami(accessToken: D4HAccessToken_ServerOnly) {
    const fetchClient = getD4HFetchClient(accessToken);

    const { data } = await fetchClient.GET("/v3/whoami");

    return data;
}

type Props = PageProps<`/orgs/[slug]/admin/d4h-access-tokens/[token_id]/whoami`>;

export const instant = true;

export default function Admin_D4HAccessToken_Whoami_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton breadcrumbs={2} />}>
                <Admin_D4HAccessToken_Whoami_Loader {...props} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * DEVELOPMENT ONLY PAGE
 */
async function Admin_D4HAccessToken_Whoami_Loader(props: Props) {
    if (!env.isDevelopment()) notFound();

    const { slug, token_id } = await props.params;
    const { organization } = await requireOrganizationWith(slug, { organization: ["update"] });

    const accessToken = await getOrganizationD4HAccessToken({
        tokenId: ProviderCredentialId.parse(token_id) ?? notFound(),
        organizationId: organization.id,
    });

    if (!accessToken) notFound();

    const fetched = await fetchWhoami(accessToken);

    const whoami = {
        raw: fetched,
        parsed: D4HWhoami.schema.safeParse(fetched),
    };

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
                <Saratoga.Title>Whoami</Saratoga.Title>
            </Saratoga.Header>
            <Eagle.Section>
                <Eagle.Content raw={whoami.raw} parsed={whoami.parsed} />
            </Eagle.Section>
        </Saratoga.Root>
    );
}
