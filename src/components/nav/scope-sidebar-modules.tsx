/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Sidebar content for the user and system scopes. Like the org and team scopes' menus, each is
 * the `menu` of its scope root's `ScopeShell` (`user/layout.tsx`, `system/layout.tsx`), so
 * nothing picks a menu by path. Neither is gated by per-org settings or roles: the user menu's
 * one input is the user modules' flag state, and the system menu has none.
 */

"use client";

import { NavCollapsible, NavItem, NavSection } from "@/components/nav/nav-section";
import { systemModules, userModules, type UserModuleId } from "@/lib/modules";
import { SystemAdmin_Sidebar_Menu } from "@/modules/system-admin/components/sidebar-menu";

/** The user scope's menu: every user module whose flag is on. */
export function UserSidebar_Modules({
    userModuleFlags,
}: {
    /** Whether each user module's flag is on for this deployment; flagged-off modules are hidden. */
    userModuleFlags: Record<UserModuleId, boolean>;
}) {
    return (
        <NavSection>
            {userModules
                .filter((mod) => userModuleFlags[mod.id])
                .map((mod) => {
                    const Icon = mod.icon;
                    return (
                        <NavItem key={mod.id} icon={<Icon />} label={mod.label} href={mod.href()} />
                    );
                })}
        </NavSection>
    );
}

/** The system scope's menu. */
export function SystemSidebar_Modules() {
    return (
        <NavSection>
            {systemModules.map((mod) => {
                const Icon = mod.icon;
                return (
                    <NavCollapsible
                        key={mod.id}
                        icon={<Icon />}
                        label={mod.label}
                        href={mod.href()}
                    >
                        <SystemAdmin_Sidebar_Menu />
                    </NavCollapsible>
                );
            })}
        </NavSection>
    );
}
