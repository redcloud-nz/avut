/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Building2Icon, ChevronRightIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import { useSuspenseQueries } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";
import { Show } from "@/components/show";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemMedia,
    ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { systemModules } from "@/lib/modules";
import { groupTeamsByOrganization, type OrgTeamGroup } from "@/lib/org-team-groups";
import { route } from "@/lib/routes";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { trpc } from "@/trpc/client";
import type { RouterOutput } from "@/trpc/routers/_app";

export function OrgSelector_Card() {
    const [{ data: session }, { data: memberships }, { data: teamGrants }] = useSuspenseQueries({
        queries: [
            sessionQueryOptions(),
            trpc.user.listMemberships.queryOptions(),
            trpc.user.listTeamGrants.queryOptions(),
        ],
    });

    const groups = groupTeamsByOrganization(memberships, teamGrants);

    return (
        <Card>
            <CardHeader>
                <CardTitle>Your organisations</CardTitle>
            </CardHeader>
            <CardContent>
                <Show
                    when={groups.length > 0}
                    fallback={
                        <Empty>
                            <EmptyHeader>
                                <EmptyTitle>No Organisation Memberships</EmptyTitle>
                                <EmptyDescription>
                                    You do not have access to any organisations yet.
                                </EmptyDescription>
                            </EmptyHeader>
                        </Empty>
                    }
                >
                    {groups.map((group) => (
                        <Fragment key={group.organization.id}>
                            <OrgRow group={group} />
                            {group.teams.map((team) => (
                                <Item key={team.id} size="sm" className="pl-10" asChild>
                                    <Link href={route("/teams/[slug]", { slug: team.slug })}>
                                        <ItemMedia>
                                            <UsersIcon className="size-4" />
                                        </ItemMedia>
                                        <ItemContent>
                                            <ItemTitle>{team.name}</ItemTitle>
                                        </ItemContent>
                                        <ItemActions>
                                            <ChevronRightIcon className="size-4" />
                                        </ItemActions>
                                    </Link>
                                </Item>
                            ))}
                        </Fragment>
                    ))}
                </Show>

                {/* System (non-org) modules. Today these are all admin-gated, so a plain
                    role check is enough; a per-module permission model comes with a
                    future per-user enable/configure split. Gives a system admin with
                    no/many org memberships a way out of this screen. */}
                <Show when={session?.user?.role === "admin" && systemModules.length > 0}>
                    <div className="mt-4 mb-2 border-t pt-4 font-medium">System</div>

                    {systemModules.map((mod) => {
                        const Icon = mod.icon;

                        return (
                            <Item key={mod.id} asChild>
                                <Link href={mod.href()}>
                                    <ItemMedia>
                                        <Icon className="size-5" />
                                    </ItemMedia>
                                    <ItemContent>
                                        <ItemTitle>{mod.label}</ItemTitle>
                                    </ItemContent>
                                    <ItemActions>
                                        <ChevronRightIcon className="size-4" />
                                    </ItemActions>
                                </Link>
                            </Item>
                        );
                    })}
                </Show>
            </CardContent>
        </Card>
    );
}

type OrgGroup = OrgTeamGroup<
    RouterOutput["user"]["listMemberships"][number],
    RouterOutput["user"]["listTeamGrants"][number]
>;

/** An org's row: a link to the org scope with the caller's roles, or a plain row when they can't open it. */
function OrgRow({ group }: { group: OrgGroup }) {
    const body = (
        <>
            <ItemMedia>
                <Building2Icon className="size-5" />
            </ItemMedia>
            <ItemContent>
                <ItemTitle>{group.organization.name}</ItemTitle>
                {group.membership && group.membership.roles.length > 0 && (
                    <ItemDescription>
                        {OrganizationRole.formatList(group.membership.roles)}
                    </ItemDescription>
                )}
            </ItemContent>
        </>
    );

    if (!group.canOpen) return <Item>{body}</Item>;

    return (
        <Item asChild>
            <Link href={route("/orgs/[slug]", { slug: group.organization.slug })}>
                {body}
                <ItemActions>
                    <ChevronRightIcon className="size-4" />
                </ItemActions>
            </Link>
        </Item>
    );
}

/**
 * Placeholder for `OrgSelector_Card` while it streams in behind its own `<Suspense>`
 * boundary — see `user/page.tsx`.
 */
export function OrgSelector_Skeleton() {
    return (
        <Card aria-busy="true" aria-label="Loading organisations">
            <CardHeader>
                <Skeleton className="h-6 w-2/3" />
            </CardHeader>
            <CardContent className="space-y-3">
                {Array.from({ length: 3 }, (_, i) => (
                    <div key={i} className="flex items-center gap-3">
                        <Skeleton className="size-5 rounded" />
                        <div className="flex-1 space-y-1.5">
                            <Skeleton className="h-4 w-1/3" />
                            <Skeleton className="h-3 w-1/4" />
                        </div>
                    </div>
                ))}
            </CardContent>
        </Card>
    );
}
