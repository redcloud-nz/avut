/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Building2Icon, ChevronsUpDown, ShieldIcon, UserIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";

import { useSuspenseQueries } from "@tanstack/react-query";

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
import { groupTeamsByOrganization } from "@/lib/org-team-groups";
import { route } from "@/lib/routes";
import { trpc } from "@/trpc/client";

const ScopeIcons = {
    user: UserIcon,
    system: ShieldIcon,
    organization: Building2Icon,
    team: UsersIcon,
} as const;

const ScopeLabels = {
    user: "Personal Account",
    system: "System",
    organization: "Select organisation",
    team: "Select team",
} as const;

/**
 * Placeholder for `ScopeSwitcher` — the `<Suspense>` fallback in `(authenticated)/layout.tsx`.
 * Deliberately not `SidebarMenuSkeleton`: that picks a random width per render, which never
 * matches between the server HTML and hydration.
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
 * Always-rendered scope switcher: the persistent indicator of which of the four scope roots
 * (an organization, a team the caller is granted, the user's own `/user`, or the site-wide
 * `/system`) the current route is in, and a way to jump directly to any of them. Lists each
 * org with the caller's grants on its slugged, Active teams (`user.listTeamGrants`) indented
 * below it (`groupTeamsByOrganization`); an org the caller can't open is a plain label. Replaces the old org-only module switcher
 * (`OrgModuleListMenu`) — module-level navigation within a scope is a separate concern, not
 * this component's job.
 */
export function ScopeSwitcher() {
    const currentScope = useCurrentScope();

    const [{ data: session }, { data: memberships }, { data: teamGrants }] = useSuspenseQueries({
        queries: [
            trpc.user.getSession.queryOptions(),
            trpc.user.listMemberships.queryOptions(),
            trpc.user.listTeamGrants.queryOptions(),
        ],
    });

    const groups = groupTeamsByOrganization(memberships, teamGrants);

    const CurrentIcon = currentScope ? ScopeIcons[currentScope.scope] : Building2Icon;
    let currentLabel: string;
    switch (currentScope?.scope) {
        case "user":
            currentLabel = ScopeLabels.user;
            break;
        case "system":
            currentLabel = ScopeLabels.system;
            break;
        case "team":
            currentLabel =
                teamGrants.find((g) => g.team.slug === currentScope.slug)?.team.name ??
                ScopeLabels.team;
            break;
        default:
            currentLabel =
                memberships.find((m) => m.organization.slug === currentScope?.slug)?.organization
                    .name ?? ScopeLabels.organization;
    }

    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <SidebarMenuButton
                            size="lg"
                            className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                        >
                            <div className="flex size-6 items-center justify-center rounded-full bg-sidebar-accent">
                                <CurrentIcon className="size-4" />
                            </div>
                            <div className="font-semibold text-md truncate">{currentLabel}</div>
                            <ChevronsUpDown className="ml-auto size-4" />
                        </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent size="trigger">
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
                                                    <span className="truncate">
                                                        {group.organization.name}
                                                    </span>
                                                </DropdownMenuLabel>
                                            )}
                                            {group.teams.map((team) => (
                                                <DropdownMenuItem key={team.id} inset asChild>
                                                    <Link
                                                        href={route("/teams/[slug]", {
                                                            slug: team.slug,
                                                        })}
                                                    >
                                                        <UsersIcon />
                                                        <span className="truncate">
                                                            {team.name}
                                                        </span>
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
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        </SidebarMenu>
    );
}
