/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { ReactNode } from "react";

import { AVUTWordmark } from "@/components/art/avut-wordmark";
import { Std } from "@/components/blocks/std";
import { AppNavbar } from "@/components/nav/app-navbar";
import { ModeToggle } from "@/components/nav/mode-toggle";
import { NotificationsMenu } from "@/components/nav/notifications-menu";
import { type ScopeSwitcherCurrent } from "@/components/nav/scope-switcher";
import { UserMenu } from "@/components/nav/user-menu";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarRail,
} from "@/components/ui/sidebar";
import { WhatsNewVersionButton } from "@/components/whats-new/whats-new-button";

/**
 * The app frame for one scope: the sidebar (logo, notifications, theme and user menu, the scope's
 * menu, the version button)
 * beside the page column (navbar, then the page).
 *
 * Each scope root's layout (`orgs/[slug]`, `teams/[slug]`, `user`, `system`) renders it, inside
 * its own providers, so the menu reads the scope's context directly and renders on the server.
 * Nothing in the frame itself waits: only the switcher's label and the menu may, each behind its
 * own `Suspense`.
 *
 * The sidebar has to come with the page column: shadcn's `<Sidebar>` renders a gap div that must
 * be a flex sibling of the inset (both direct children of `SidebarProvider`'s wrapper, in
 * `AppProviders`). The provider stays above, so the sidebar's open state survives a scope switch;
 * the shell itself remounts then.
 */
export function ScopeShell({
    current,
    menu,
    children,
}: {
    /** The scope this is, for the switcher: its kind and the name to show. */
    current: ScopeSwitcherCurrent;
    /** The scope's module menu. A menu that reads data brings its own boundary. */
    menu: ReactNode;
    children: ReactNode;
}) {
    return (
        <>
            {/* No border: the sidebar and navbar are one surface, and the page sheet's own edge
                separates it (see `Std.SidebarInset`). */}
            <Sidebar className="group-data-[side=left]:border-r-0">
                {/* Level with the navbar, the same height. None of these reads data to render its
                    button: only the unread dot (browser-only) and the menus' contents (mounted
                    when opened) do, so nothing here waits or shifts. */}
                <SidebarHeader className="h-(--header-height) flex-row items-center gap-1 px-2 py-0">
                    <AVUTWordmark className="ml-2" />
                    <div className="ml-auto flex items-center gap-1">
                        <NotificationsMenu />
                        <ModeToggle />
                        <UserMenu />
                    </div>
                </SidebarHeader>
                <SidebarContent className="overflow-hidden">
                    {/* No reserved gutter: the menu rarely scrolls, and a reserved one leaves its right
                        edge wider than its left. */}
                    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)]">
                        {menu}
                    </div>
                </SidebarContent>
                <SidebarFooter>
                    <div className="flex justify-center text-center text-xs text-muted-foreground">
                        <WhatsNewVersionButton />
                    </div>
                </SidebarFooter>
                <SidebarRail />
            </Sidebar>
            <Std.SidebarInset navbar={<AppNavbar current={current} />}>{children}</Std.SidebarInset>
        </>
    );
}
