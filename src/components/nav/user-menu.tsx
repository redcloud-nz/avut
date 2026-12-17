/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { CircleUserRoundIcon, LogOutIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";
import {
    PersonalD4HAccessTokensIcon,
    PersonalProfileIcon,
    PersonalSettingsIcon,
    SwitchOrganizationIcon,
} from "@/components/icons";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { WhatsNewMenuItem } from "@/components/whats-new/whats-new-button";
import { signOutUrl } from "@/lib/auth-redirect";
import { getUserInitials } from "@/lib/utils";

/**
 * The navbar's user menu.
 *
 * The trigger reads no data, so it renders in the static frame and never shifts the navbar. Only
 * the identity at the top of the dropdown reads the session, and the dropdown's content mounts
 * only when it opens, by which time the current-user promise has usually resolved.
 */
export function UserMenu() {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="User menu">
                    <CircleUserRoundIcon />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent size="md" side="bottom" align="start" sideOffset={4}>
                <Suspense fallback={<UserMenu_IdentitySkeleton />}>
                    <UserMenu_Identity />
                </Suspense>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                    <DropdownMenuLabel>User Settings</DropdownMenuLabel>
                    <DropdownMenuItem asChild>
                        <Link href="/user/settings/account">
                            <PersonalProfileIcon />
                            <span>Account</span>
                        </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <Link href="/user/settings/organizations">
                            <SwitchOrganizationIcon />
                            <span>Organisations</span>
                        </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <Link href="/user/settings/d4h">
                            <PersonalD4HAccessTokensIcon />
                            <span>D4H</span>
                        </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                        <Link href="/user/settings/preferences">
                            <PersonalSettingsIcon />
                            <span>Preferences</span>
                        </Link>
                    </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                    <WhatsNewMenuItem />
                    <DropdownMenuItem asChild>
                        <Link href={signOutUrl()}>
                            <LogOutIcon />
                            <span>Sign Out</span>
                        </Link>
                    </DropdownMenuItem>
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** Who's signed in: avatar, name and email, from the current user's session. */
function UserMenu_Identity() {
    const { data: session } = useSuspenseQuery(sessionQueryOptions());
    if (!session) return null;

    return (
        <DropdownMenuLabel className="p-0 font-normal">
            <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="h-8 w-8 rounded-full">
                    <AvatarImage src={session.user.image ?? ""} alt={session.user.name} />
                    <AvatarFallback className="rounded-lg">
                        {getUserInitials(session.user.name)}
                    </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold">{session.user.name}</span>
                    <span className="truncate text-xs">{session.user.email}</span>
                </div>
            </div>
        </DropdownMenuLabel>
    );
}

/** The identity row's shape while the session loads, so the menu doesn't resize. */
function UserMenu_IdentitySkeleton() {
    return (
        <div className="flex items-center gap-2 px-1 py-1.5">
            <Skeleton className="size-8 rounded-full" />
            <div className="grid flex-1 gap-1">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-32" />
            </div>
        </div>
    );
}
