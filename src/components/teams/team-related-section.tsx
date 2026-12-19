/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ChevronRightIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useId, type ReactNode } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { ClientSuspense } from "@/components/client-only";
import { Protect } from "@/components/protect";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrganization } from "@/hooks/use-organization";
import type { TeamId } from "@/lib/schemas/team";
import { isActiveTeamMembership } from "@/lib/schemas/team-membership";
import { trpc } from "@/trpc/client";

/**
 * A team detail page's **Related** section, in the secondary column: a tile counting the team's
 * personnel, linking to its Members page, and (behind `member: ["view"]`) a tile counting the
 * users with access, linking to its Users page. Shared by org admin and team admin, which pass
 * their own hrefs and, in `action`, any button for the heading. The page prefetches both
 * counts (the users one only for `member: ["view"]`).
 */
export function Teams_Related_Section({
    teamId,
    membersHref,
    usersHref,
    action,
}: {
    teamId: TeamId;
    membersHref: Route;
    usersHref: Route;
    action?: ReactNode;
}) {
    const organization = useOrganization();
    const headingId = useId();

    const { data: memberships } = useSuspenseQuery(
        trpc.teams.listTeamMemberships.queryOptions({ organizationId: organization.id, teamId }),
    );

    return (
        <section aria-labelledby={headingId} className="space-y-2">
            <div className="flex min-h-8 items-center justify-between gap-2 pl-1">
                <h2 id={headingId} className="text-base font-medium">
                    Related
                </h2>
                {action}
            </div>
            <ItemGroup className="gap-2">
                <RelatedTile
                    href={membersHref}
                    title={`${memberships.filter(isActiveTeamMembership).length} Personnel`}
                    description="assigned to this team"
                />
                <Protect permissions={{ member: ["view"] }}>
                    {/* Gated, so the page doesn't prefetch it: it loads in the browser. */}
                    <ClientSuspense fallback={<Skeleton className="h-[66px] w-full rounded-md" />}>
                        <UsersTile teamId={teamId} href={usersHref} />
                    </ClientSuspense>
                </Protect>
            </ItemGroup>
        </section>
    );
}

function UsersTile({ teamId, href }: { teamId: TeamId; href: Route }) {
    const organization = useOrganization();

    const { data: users } = useSuspenseQuery(
        trpc.teamUsers.listTeamUsers.queryOptions({ organizationId: organization.id, teamId }),
    );

    return (
        <RelatedTile
            href={href}
            title={`${users.length} ${users.length === 1 ? "User" : "Users"}`}
            description="with access to this team"
        />
    );
}

function RelatedTile({
    href,
    title,
    description,
}: {
    href: Route;
    title: string;
    description: string;
}) {
    return (
        <Item variant="outline" role="listitem" asChild>
            <Link href={href}>
                <ItemContent>
                    <ItemTitle>{title}</ItemTitle>
                    <ItemDescription>{description}</ItemDescription>
                </ItemContent>
                <ItemActions>
                    <ChevronRightIcon aria-hidden className="text-muted-foreground size-4" />
                </ItemActions>
            </Link>
        </Item>
    );
}
