/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user
 */

import { connection } from "next/server";
import { Suspense } from "react";

import { ScopeShell } from "@/components/nav/scope-shell";
import { UserSidebar_Modules } from "@/components/nav/scope-sidebar-modules";
import { SidebarMenu_Skeleton } from "@/components/nav/sidebar-menu-boundary";
import { resolveUserModuleFlags } from "@/server/module-flags";

/**
 * The user scope's frame. Nothing here awaits: only the menu waits, on the user modules' flags,
 * in a hole of its own, and renders on the server.
 */
export default function User_Layout(props: LayoutProps<"/user">) {
    return (
        <ScopeShell
            current={{ scope: "user", label: "Personal Account" }}
            menu={
                <Suspense fallback={<SidebarMenu_Skeleton />}>
                    <UserSidebar_ModulesHole />
                </Suspense>
            }
        >
            {props.children}
        </ScopeShell>
    );
}

/** The user scope's menu, behind the user modules' flag state. */
async function UserSidebar_ModulesHole() {
    // Flag evaluation uses `Math.random()`, which prerendering rejects: request time first.
    await connection();
    const userModuleFlags = await resolveUserModuleFlags();

    return <UserSidebar_Modules userModuleFlags={userModuleFlags} />;
}
