/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";

import { useSuspenseQuery } from "@tanstack/react-query";

import { ItemLinkActionIcon } from "@/components/icons";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import type { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

/**
 * The Drafts tab of the Audits page: the caller's standalone audits not yet submitted, or only one
 * team's with `teamId`. Render it only for a viewer with `i3Audit: create`, which its query needs.
 */
export function D4HI3Module_DraftAudits({ teamId }: { teamId?: TeamId }) {
    const organization = useOrganization();
    const scopedRoute = useScopedRoute();
    const { formatDateTime } = usePreferences();

    const { data: drafts } = useSuspenseQuery(
        trpc.i3Audits.listDrafts.queryOptions({ organizationId: organization.id, teamId }),
    );

    if (drafts.length === 0) {
        return (
            <Empty>
                <EmptyHeader>
                    <EmptyTitle>No Draft Audits</EmptyTitle>
                    <EmptyDescription>Click New Audit to start one.</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    return (
        <>
            <p className="text-sm text-muted-foreground">
                Your draft audits are listed below. Click one to continue it, or New Audit to start
                another.
            </p>
            <ItemGroup>
                {drafts.map((draft) => (
                    <Item key={draft.id} variant="outline" asChild>
                        <Link
                            href={scopedRoute(
                                {
                                    organization: "/orgs/[slug]/d4h-i3/audits/drafts/[instance_id]",
                                    team: "/teams/[slug]/d4h-i3/audits/drafts/[instance_id]",
                                },
                                { instance_id: draft.id },
                            )}
                        >
                            <ItemContent>
                                <ItemTitle>{draft.memberName}</ItemTitle>
                                <ItemDescription>
                                    {[
                                        draft.bundle?.name,
                                        // One team's list leaves the team out.
                                        teamId ? undefined : draft.team.name,
                                        `Started ${formatDateTime(draft.createdAt)}`,
                                    ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </ItemDescription>
                            </ItemContent>
                            <ItemActions>
                                <ItemLinkActionIcon />
                            </ItemActions>
                        </Link>
                    </Item>
                ))}
            </ItemGroup>
        </>
    );
}
