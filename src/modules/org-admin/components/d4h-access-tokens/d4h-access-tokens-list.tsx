/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import { usePreferences } from "@/hooks/use-preferences";
import { getD4HServer } from "@/lib/d4h-servers";
import { route } from "@/lib/routes";
import { D4HAccessToken } from "@/lib/schemas/d4h-access-token";
import { OrganizationData } from "@/lib/schemas/organization";
import { ProviderCredentialAccess } from "@/lib/schemas/provider-credential";
import { trpc } from "@/trpc/client";

import { AdminModule_AddD4HAccessToken_Dialog } from "./add-d4h-access-token-dialog";

interface AdminModule_D4HAccessTokensListProps {
    organization: OrganizationData;
}

export function AdminModule_D4HAccessTokensList({
    organization,
}: AdminModule_D4HAccessTokensListProps) {
    const { formatDateTime } = usePreferences();

    const { data: d4hAccessTokens, dataUpdatedAt } = useSuspenseQuery(
        trpc.d4hAccessTokens.listOrganizationAccessTokens.queryOptions({
            organizationId: organization.id,
        }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>D4H Access Tokens</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ organization: ["update"] }}>
                        <AdminModule_AddD4HAccessToken_Dialog organization={organization} />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="d4h-access-tokens"
                noun="D4H access tokens"
                records={d4hAccessTokens.toSorted((a, b) =>
                    tokenTitle(a).localeCompare(tokenTitle(b)),
                )}
                recordsUpdatedAt={dataUpdatedAt}
                rowLink={(token) => ({
                    href: route("/orgs/[slug]/admin/d4h-access-tokens/[token_id]", {
                        slug: organization.slug,
                        token_id: token.id,
                    }),
                    sharedName: `d4h-access-token-name-${token.id}`,
                    queryKey: trpc.d4hAccessTokens.getOrganizationAccessToken.queryKey({
                        organizationId: organization.id,
                        tokenId: token.id,
                    }),
                })}
                columns={[
                    {
                        id: "label",
                        header: "Label",
                        cell: tokenTitle,
                        search: tokenTitle,
                        width: 2,
                    },
                    {
                        id: "id",
                        header: "ID",
                        cell: (token) => <span className="font-mono">{token.id}</span>,
                        search: (token) => token.id,
                        optional: "hidden",
                        width: 2,
                    },
                    {
                        id: "access",
                        header: "Access",
                        cell: (token) => ProviderCredentialAccess.labels[token.access],
                        stacked: true,
                    },
                    {
                        id: "server",
                        header: "Server",
                        cell: (token) => getD4HServer(token.serverCode)?.name,
                    },
                    {
                        id: "createdAt",
                        header: "Created At",
                        cell: (token) => formatDateTime(token.createdAt),
                        optional: "shown",
                        width: 2,
                    },
                ]}
            />
        </Saratoga.Root>
    );
}

/** Reads the same as the title of the token's page, which the name glides into. */
function tokenTitle(token: D4HAccessToken) {
    return token.label || `Access Token: ${token.id}`;
}
