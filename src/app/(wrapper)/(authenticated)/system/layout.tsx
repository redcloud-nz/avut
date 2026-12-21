/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system
 */

import { Suspense } from "react";

import { ScopeShell } from "@/components/nav/scope-shell";
import { SystemSidebar_Modules } from "@/components/nav/scope-sidebar-modules";
import { SidebarMenu_Skeleton } from "@/components/nav/sidebar-menu-boundary";

/**
 * The system scope's frame. Its menu needs no data, but it reads `usePathname()` for the active
 * item, which suspends while prerendering a route with an unknown param
 * (`/system/admin/users/[user_id]`, …). So the menu waits in a boundary of its own, and the rest
 * of the frame stays in the static shell instead of falling back to `(wrapper)/loading.tsx`.
 * The admin gate is each `system/admin` page's own `requireSystemAdmin()`, in its loader.
 */
export default function System_Layout(props: LayoutProps<"/system">) {
    return (
        <ScopeShell
            current={{ scope: "system", label: "System" }}
            menu={
                <Suspense fallback={<SidebarMenu_Skeleton />}>
                    <SystemSidebar_Modules />
                </Suspense>
            }
        >
            {props.children}
        </ScopeShell>
    );
}
