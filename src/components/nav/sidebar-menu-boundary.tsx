/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { ReactNode, Suspense } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { SidebarGroup, SidebarMenu, SidebarMenuItem } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { isHttpAccessInterrupt, isRedirectInterrupt } from "@/lib/next-interrupts";

/**
 * Wraps a scope's sidebar menu that reads data (the org's, the team's).
 *
 * Shows the skeleton while it loads, and a one-line notice if it fails, so a failure never leaves
 * the sidebar silently blank. That includes the menu of an unknown org or one the viewer isn't a
 * member of, beside the page's own 404. Without this, the failure would reach the app's root
 * boundary: the menu renders in the scope's layout (through `ScopeShell`), above the segment's
 * own `error.tsx` and `not-found.tsx`. No retry, by design: the page beside it fails the same way.
 *
 * A redirect (a stale session, a closed account) is rethrown, so Next follows it. A 404 or 403 is
 * the page's to show, so it's caught. Neither is logged.
 */
export function SidebarMenuBoundary({ children }: { children: ReactNode }) {
    return (
        <ErrorBoundary
            onError={(error) => {
                if (!isRedirectInterrupt(error) && !isHttpAccessInterrupt(error)) {
                    console.error("Sidebar menu failed to load:", error);
                }
            }}
            fallbackRender={({ error }) => {
                if (isRedirectInterrupt(error)) throw error;
                return (
                    <SidebarGroup>
                        <p className="px-2 text-sm text-muted-foreground">
                            Couldn&apos;t load the menu.
                        </p>
                    </SidebarGroup>
                );
            }}
        >
            <Suspense fallback={<SidebarMenu_Skeleton />}>{children}</Suspense>
        </ErrorBoundary>
    );
}

/** A sidebar menu while it loads: five rows. */
export function SidebarMenu_Skeleton() {
    return (
        <SidebarGroup>
            <SidebarMenu>
                {Array.from({ length: 5 }, (_, i) => (
                    <SidebarMenuItem key={i}>
                        <Skeleton className="h-8 w-full" />
                    </SidebarMenuItem>
                ))}
            </SidebarMenu>
        </SidebarGroup>
    );
}
