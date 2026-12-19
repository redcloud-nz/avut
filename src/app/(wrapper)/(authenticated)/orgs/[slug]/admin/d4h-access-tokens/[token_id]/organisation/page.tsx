/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin/d4h-access-tokens/[token_id]/organisation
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
import { D4HOrganisation } from "@/lib/schemas/d4h/organisation";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { getOrganizationD4HAccessToken, toD4HCredentialRef } from "@/server/d4h-access-token";
import { getD4HFetchClient, getD4HTokenMetadata } from "@/server/d4h-api/client";
import { requireOrganizationWith } from "@/server/organization-access";

async function fetchOrganisation(accessToken: D4HAccessToken_ServerOnly) {
    const fetchClient = getD4HFetchClient(accessToken);

    const { d4HTeams } = await getD4HTokenMetadata(toD4HCredentialRef(accessToken));

    const { data, response } = await fetchClient.GET(
        "/v3/{context}/{contextId}/organisations/{organisationId}",
        {
            params: {
                path: {
                    context: "team",
                    contextId: d4HTeams[0].id,
                    organisationId: d4HTeams[0].owner!.id,
                },
            },
        },
    );
    if (!response.ok) {
        throw new Error(`Failed to fetch D4H whoami: ${response.status} ${response.statusText}`);
    }
    return data;
}

type Props = PageProps<`/orgs/[slug]/admin/d4h-access-tokens/[token_id]/organisation`>;

export const instant = true;

export default function Admin_D4HAccessToken_Organisation_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton breadcrumbs={2} />}>
                <Admin_D4HAccessToken_Organisation_Loader {...props} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * DEVELOPMENT ONLY PAGE
 */
async function Admin_D4HAccessToken_Organisation_Loader(props: Props) {
    if (!env.isDevelopment()) notFound();

    const { slug, token_id } = await props.params;
    const { organization } = await requireOrganizationWith(slug, { organization: ["update"] });

    const accessToken = await getOrganizationD4HAccessToken({
        tokenId: ProviderCredentialId.parse(token_id) ?? notFound(),
        organizationId: organization.id,
    });

    if (!accessToken) notFound();

    const fetched = await fetchOrganisation(accessToken);

    const organisation = {
        raw: fetched,
        parsed: D4HOrganisation.schema.safeParse(fetched),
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
                <Saratoga.Title>Organisation</Saratoga.Title>
            </Saratoga.Header>
            <Eagle.Section>
                <Eagle.Content raw={organisation.raw} parsed={organisation.parsed} />
            </Eagle.Section>
        </Saratoga.Root>
    );
}
