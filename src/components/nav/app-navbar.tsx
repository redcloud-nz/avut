/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Suspense } from "react";

import { PageHelpButton, PageHelpButton_Disabled } from "@/components/docs/help-button";
import { ScopeSwitcher, type ScopeSwitcherCurrent } from "@/components/nav/scope-switcher";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

/**
 * The app's one navbar, rendered by each scope root's `ScopeShell` above the page's own
 * `<Suspense>`, so it stays up while a page loads. It carries no page data.
 *
 * It's part of the static frame, buttons included. Help is the one part that depends on
 * the route: `usePathname()` suspends while prerendering routes with unknown params, and its
 * `?help=` setter reads `useSearchParams()`, which suspends during prerender on every route. It
 * shows disabled until then, and on pages with no help card.
 *
 * Layout: a thin strip of the grey frame above the page sheet (see `Std.SidebarInset`). The
 * sidebar toggle and the scope switcher sit at its left edge, over the sheet's corner, and Help
 * at its right edge. No logo: the switcher says where you are, on a phone too, where the sidebar
 * is a drawer. Notifications, theme and the user menu are in the sidebar's top row, level with
 * this one (`ScopeShell`), so the switcher has the width to itself.
 */
export function AppNavbar({ current }: { current: ScopeSwitcherCurrent }) {
    return (
        <header
            data-component="AppNavbar"
            className={cn(
                "bg-navbar sticky top-0 flex h-(--header-height) w-full shrink-0 items-center justify-between gap-1 px-1.5 z-0",
                // EXPLORE(shell-design): as wide as the sheet below it (see `Std.SidebarInset`),
                // so the sheet covers all of it when it scrolls over.
                "md:group-has-[[data-sheet=standard]]/inset:w-[min(100%_-_0.5rem,var(--sheet-width))]",
            )}
        >
            <div className="flex min-w-0 items-center gap-1">
                <SidebarTrigger />
                <ScopeSwitcher current={current} />
            </div>
            {/* Always there: disabled on pages with no help card, and while it suspends during
                prerender (`usePathname()` on routes with unknown params, the `?help=` setter's
                `useSearchParams()` on every route), so nothing shifts when it settles. */}
            <Suspense fallback={<PageHelpButton_Disabled />}>
                <PageHelpButton />
            </Suspense>
        </header>
    );
}
