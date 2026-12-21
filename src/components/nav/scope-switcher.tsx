/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import {
    Building2Icon,
    ChevronsUpDown,
    RotateCwIcon,
    ShieldIcon,
    UserIcon,
    UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { Fragment, ReactNode, Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { QueryErrorResetBoundary, useQueryClient, useSuspenseQueries } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrganization } from "@/hooks/use-organization";
import { useTeam } from "@/hooks/use-team";
import { isRedirectInterrupt } from "@/lib/next-interrupts";
import { groupTeamsByOrganization } from "@/lib/org-team-groups";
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
 * The control at the left of the navbar, beside the sidebar toggle: which of the four scope roots (an organization, a team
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
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    className="min-w-0 gap-2 px-2 font-medium data-[state=open]:bg-accent"
                    onPointerEnter={prefetchDestinations}
                    onFocus={prefetchDestinations}
                >
                    <CurrentIcon className="size-4 text-muted-foreground" />
                    <span className="truncate">
                        <Suspense fallback={<Skeleton className="h-4 w-32" />}>
                            {current.label}
                        </Suspense>
                    </span>
                    <ChevronsUpDown className="size-3.5 text-muted-foreground" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent size="lg" align="start">
                <ScopeSwitcher_DestinationsBoundary>
                    <ScopeSwitcher_Destinations />
                </ScopeSwitcher_DestinationsBoundary>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The current org's name, for an org scope's switcher label. Waits on the org promise.
 *
 * When that promise rejects (an unknown org, or one the viewer isn't a member of), the label
 * falls back rather than rethrowing: it renders in the org layout, above the segment's
 * `not-found.tsx`, so the error would otherwise reach the app's root boundary instead of the
 * page's 404 inside the frame. The page reads the same promise and fails on its own. A redirect
 * (a stale session, a closed account) is the exception: it's rethrown, so Next follows it.
 */
export function ScopeSwitcher_OrganizationName() {
    return (
        <ErrorBoundary
            fallbackRender={({ error }) => {
                if (isRedirectInterrupt(error)) throw error;
                return <>Select organisation</>;
            }}
        >
            <OrganizationName />
        </ErrorBoundary>
    );
}

function OrganizationName() {
    return <>{useOrganization().name}</>;
}

/**
 * The current team's name, for the team scope's switcher label. Waits on the team promise, and
 * falls back the same way as `ScopeSwitcher_OrganizationName` when it rejects (an unknown or
 * inactive team, or no grant on it): the page's own `requireTeam` shows the 404 inside the frame.
 */
export function ScopeSwitcher_TeamName() {
    return (
        <ErrorBoundary
            fallbackRender={({ error }) => {
                if (isRedirectInterrupt(error)) throw error;
                return <>Select team</>;
            }}
        >
            <TeamName />
        </ErrorBoundary>
    );
}

function TeamName() {
    return <>{useTeam().name}</>;
}

/**
 * Everywhere the viewer can go. Mounted only while the dropdown is open. Lists each org with the
 * caller's grants on its slugged, Active teams indented below it (`groupTeamsByOrganization`);
 * an org the caller can't open is a plain label.
 */
function ScopeSwitcher_Destinations() {
    const [{ data: session }, { data: memberships }, { data: teamGrants }] = useSuspenseQueries({
        queries: [
            sessionQueryOptions(),
            trpc.user.listMemberships.queryOptions(),
            trpc.user.listTeamGrants.queryOptions(),
        ],
    });

    const groups = groupTeamsByOrganization(memberships, teamGrants);

    return (
        <>
            {groups.length > 0 && (
                <>
                    <DropdownMenuGroup>
                        {groups.map((group) => (
                            <Fragment key={group.organization.id}>
                                {group.canOpen ? (
                                    <DropdownMenuItem asChild>
                                        <Link
                                            href={route("/orgs/[slug]", {
                                                slug: group.organization.slug,
                                            })}
                                        >
                                            <Building2Icon />
                                            <span className="truncate">
                                                {group.organization.name}
                                            </span>
                                        </Link>
                                    </DropdownMenuItem>
                                ) : (
                                    <DropdownMenuLabel className="flex items-center gap-1.5 text-sm font-normal text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0">
                                        <Building2Icon />
                                        <span className="truncate">{group.organization.name}</span>
                                    </DropdownMenuLabel>
                                )}
                                {group.teams.map((team) => (
                                    <DropdownMenuItem key={team.id} inset asChild>
                                        <Link href={route("/teams/[slug]", { slug: team.slug })}>
                                            <UsersIcon />
                                            <span className="truncate">{team.name}</span>
                                        </Link>
                                    </DropdownMenuItem>
                                ))}
                            </Fragment>
                        ))}
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                </>
            )}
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

/**
 * The destinations' loading and error states. A failed `listMemberships` or `listTeamGrants`
 * shows a notice with a retry inside the dropdown, rather than escaping to the root `error.tsx`
 * and taking the frame with it.
 */
function ScopeSwitcher_DestinationsBoundary({ children }: { children: ReactNode }) {
    return (
        <QueryErrorResetBoundary>
            {({ reset }) => (
                <ErrorBoundary
                    onReset={reset}
                    fallbackRender={({ resetErrorBoundary }) => (
                        <DropdownMenuGroup>
                            <DropdownMenuLabel className="font-normal text-muted-foreground">
                                Couldn&apos;t load your organisations and teams.
                            </DropdownMenuLabel>
                            <DropdownMenuItem
                                onSelect={(event) => {
                                    // Keep the menu open, so the retry shows in place.
                                    event.preventDefault();
                                    resetErrorBoundary();
                                }}
                            >
                                <RotateCwIcon />
                                Try again
                            </DropdownMenuItem>
                        </DropdownMenuGroup>
                    )}
                >
                    <Suspense fallback={<ScopeSwitcher_DestinationsSkeleton />}>
                        {children}
                    </Suspense>
                </ErrorBoundary>
            )}
        </QueryErrorResetBoundary>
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
