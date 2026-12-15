/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { ReactNode } from "react";

import { Std } from "@/components/blocks/std";
import { AppNavbar } from "@/components/nav/app-navbar";
import { ScopeSwitcher, type ScopeSwitcherCurrent } from "@/components/nav/scope-switcher";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarRail,
} from "@/components/ui/sidebar";
import { WhatsNewVersionButton } from "@/components/whats-new/whats-new-button";

/**
 * The app frame for one scope: the sidebar (scope switcher, the scope's menu, the version button)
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
            <Sidebar>
                <SidebarHeader className="flex flex-row items-center pb-0">
                    <div className="min-w-0 flex-1">
                        <ScopeSwitcher current={current} />
                    </div>
                </SidebarHeader>
                <SidebarContent className="overflow-hidden">
                    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)] [scrollbar-gutter:stable]">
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
            <Std.SidebarInset navbar={<AppNavbar />}>{children}</Std.SidebarInset>
        </>
    );
}
