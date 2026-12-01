/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Building2Icon, ChevronsUpDown, ShieldIcon, UserIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { ReactNode, Suspense } from "react";

import { useQueryClient, useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentScope } from "@/hooks/use-current-scope";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { trpc } from "@/trpc/client";

const ScopeIcons = {
    user: UserIcon,
    system: ShieldIcon,
    organization: Building2Icon,
    team: UsersIcon,
} as const;

export interface ScopeSwitcherCurrent {
    scope: keyof typeof ScopeIcons;
    /** What the trigger shows: a plain name, or a component that reads it (and may suspend). */
    label: ReactNode;
}

/**
 * Placeholder for `ScopeSwitcher_FromPath` — the `<Suspense>` fallback in
 * `(authenticated)/layout.tsx`. Deliberately not `SidebarMenuSkeleton`: that picks a random width
 * per render, which never matches between the server HTML and hydration.
 */
export function ScopeSwitcher_Skeleton() {
    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <Skeleton className="h-12 w-full" />
            </SidebarMenuItem>
        </SidebarMenu>
    );
}

/**
 * The control at the top of the sidebar: which of the four scope roots (an organization, a team
 * the caller is granted, the user's own `/user`, or the site-wide `/system`) the page is in, and a
 * way to jump to any of them. Module-level navigation within a scope is a separate concern, not
 * this component's job.
 *
 * The caller says which scope it is, so the switcher doesn't work that out from the path. The
 * trigger reads no data of its own; only `current.label` may wait. The destinations (memberships,
 * team grants) load only when the dropdown opens, prefetched as soon as the pointer or focus
 * reaches the trigger.
 */
export function ScopeSwitcher({ current }: { current: ScopeSwitcherCurrent }) {
    const CurrentIcon = ScopeIcons[current.scope];
    const queryClient = useQueryClient();

    function prefetchDestinations() {
        void queryClient.prefetchQuery(trpc.user.listMemberships.queryOptions());
        void queryClient.prefetchQuery(trpc.user.listTeamGrants.queryOptions());
    }

    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <SidebarMenuButton
                            size="lg"
                            className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                            onPointerEnter={prefetchDestinations}
                            onFocus={prefetchDestinations}
                        >
                            <div className="flex size-6 items-center justify-center rounded-full bg-sidebar-accent">
                                <CurrentIcon className="size-4" />
                            </div>
                            <div className="font-semibold text-md truncate">
                                <Suspense fallback={<Skeleton className="h-4 w-32" />}>
                                    {current.label}
                                </Suspense>
                            </div>
                            <ChevronsUpDown className="ml-auto size-4" />
                        </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent size="trigger">
                        <Suspense fallback={<ScopeSwitcher_DestinationsSkeleton />}>
                            <ScopeSwitcher_Destinations />
                        </Suspense>
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        </SidebarMenu>
    );
}

/**
 * `ScopeSwitcher` with its scope worked out from the path, for the shared sidebar in
 * `(authenticated)/layout.tsx`. Interim: it goes once each scope root renders its own
 * `ScopeShell` and passes `current` itself (`docs/plans/2026-12-01-layout-promises.md`, task 7b).
 * The org and team labels read the memberships and grants that layout prefetches.
 */
export function ScopeSwitcher_FromPath() {
    const currentScope = useCurrentScope();

    let current: ScopeSwitcherCurrent;
    switch (currentScope?.scope) {
        case "user":
            current = { scope: "user", label: "Personal Account" };
            break;
        case "system":
            current = { scope: "system", label: "System" };
            break;
        case "team":
            current = { scope: "team", label: <TeamNameFromSlug slug={currentScope.slug} /> };
            break;
        case "organization":
            current = {
                scope: "organization",
                label: <OrganizationNameFromSlug slug={currentScope.slug} />,
            };
            break;
        default:
            current = { scope: "organization", label: "Select organisation" };
    }

    return <ScopeSwitcher current={current} />;
}

/** Interim, for `ScopeSwitcher_FromPath`: a team's name from the caller's grants, by slug. */
function TeamNameFromSlug({ slug }: { slug: string }) {
    const { data: teamGrants } = useSuspenseQuery(trpc.user.listTeamGrants.queryOptions());
    return <>{teamGrants.find((g) => g.team.slug === slug)?.team.name ?? "Select team"}</>;
}

/** Interim, for `ScopeSwitcher_FromPath`: an org's name from the caller's memberships, by slug. */
function OrganizationNameFromSlug({ slug }: { slug: string }) {
    const { data: memberships } = useSuspenseQuery(trpc.user.listMemberships.queryOptions());
    return (
        <>
            {memberships.find((m) => m.organization.slug === slug)?.organization.name ??
                "Select organisation"}
        </>
    );
}

/** The current org's name, for an org scope's switcher label. Waits on the org promise. */
export function ScopeSwitcher_OrganizationName() {
    return <>{useOrganization().name}</>;
}

/** Everywhere the viewer can go. Mounted only while the dropdown is open. */
function ScopeSwitcher_Destinations() {
    const [{ data: session }, { data: memberships }, { data: teamGrants }] = useSuspenseQueries({
        queries: [
            sessionQueryOptions(),
            trpc.user.listMemberships.queryOptions(),
            trpc.user.listTeamGrants.queryOptions(),
        ],
    });

    // Name each team's org only when the caller is in more than one, so teams can't be confused.
    const showTeamOrg = memberships.length > 1;

    return (
        <>
            <DropdownMenuGroup>
                <DropdownMenuLabel>Organisations</DropdownMenuLabel>
                {memberships.map((membership) => (
                    <DropdownMenuItem key={membership.organization.id} asChild>
                        <Link href={route("/orgs/[slug]", { slug: membership.organization.slug })}>
                            <Building2Icon />
                            {membership.organization.name}
                        </Link>
                    </DropdownMenuItem>
                ))}
            </DropdownMenuGroup>
            {teamGrants.length > 0 && (
                <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                        <DropdownMenuLabel>Teams</DropdownMenuLabel>
                        {teamGrants.map((grant) => (
                            <DropdownMenuItem key={grant.team.id} asChild>
                                <Link href={route("/teams/[slug]", { slug: grant.team.slug })}>
                                    <UsersIcon />
                                    <span className="truncate">{grant.team.name}</span>
                                    {showTeamOrg && (
                                        <span className="ml-auto truncate text-xs text-muted-foreground">
                                            {grant.organization.name}
                                        </span>
                                    )}
                                </Link>
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuGroup>
                </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
                <DropdownMenuItem asChild>
                    <Link href="/user">
                        <UserIcon />
                        Personal Account
                    </Link>
                </DropdownMenuItem>
                {session?.user.role === "admin" && (
                    <DropdownMenuItem asChild>
                        <Link href="/system/admin">
                            <ShieldIcon />
                            System Admin
                        </Link>
                    </DropdownMenuItem>
                )}
            </DropdownMenuGroup>
        </>
    );
}

function ScopeSwitcher_DestinationsSkeleton() {
    return (
        <div className="flex flex-col gap-2 p-2" aria-busy="true">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-full" />
        </div>
    );
}
