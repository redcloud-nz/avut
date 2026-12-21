/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/settings/d4h/access-tokens/[token_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { UserSettings_D4HAccessTokenContent } from "@/modules/user-settings/components/d4h-access-token-content";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/user/settings/d4h/access-tokens/[token_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { token_id } = await props.params;
    const tokenId = ProviderCredentialId.parse(token_id) ?? notFound();

    const tokens = await fetchQuery(trpc.d4hAccessTokens.listPersonalAccessTokens.queryOptions());
    const token = tokens.find((t) => t.id === tokenId);

    return { title: token ? `D4H — ${token.organization.name}` : "D4H Access Token" };
}

export default function UserSettings_D4HAccessToken_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="D4H Personal Access Token"
                        mainCards={1}
                        secondaryCards={0}
                    />
                }
            >
                <UserSettings_D4HAccessToken_Loader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * Loads the user's personal access tokens (AVUT records; the page reads nothing from D4H) and
 * finds this one among them.
 */
async function UserSettings_D4HAccessToken_Loader({ params }: Pick<Props, "params">) {
    const { token_id } = await params;
    const tokenId = ProviderCredentialId.parse(token_id) ?? notFound();

    const tokens = await fetchQuery(trpc.d4hAccessTokens.listPersonalAccessTokens.queryOptions());
    if (!tokens.some((t) => t.id === tokenId)) notFound();

    return (
        <HydrateClient>
            <UserSettings_D4HAccessTokenContent tokenId={tokenId} />
        </HydrateClient>
    );
}
