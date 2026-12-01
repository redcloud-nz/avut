/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system
 */

import { ScopeShell } from "@/components/nav/scope-shell";
import { SystemSidebar_Modules } from "@/components/nav/scope-sidebar-modules";

/**
 * The system scope's frame. Its menu needs no data, so the whole frame is static.
 * `system/admin/layout.tsx` is still the scope's (blocking) admin gate, below the frame.
 */
export default function System_Layout(props: LayoutProps<"/system">) {
    return (
        <ScopeShell current={{ scope: "system", label: "System" }} menu={<SystemSidebar_Modules />}>
            {props.children}
        </ScopeShell>
    );
}
