/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Static sidebar for the org scope: every enabled module as its own `NavCollapsible` section,
 * shown together regardless of which module's page is current.
 *
 * Rendered by `orgs/[slug]/layout.tsx` (inside its real `OrganizationProvider`) as the `menu` of
 * its `ScopeShell`, which renders the whole sidebar in the scope's own layout — not a `@sidebar`
 * parallel route. That mechanism turned out not to reliably invoke
 * `@sidebar/orgs/[slug]/layout.tsx` for routes nested below `/orgs/[slug]` once the per-module
 * slot folders were removed, so `useOrganization` calls there ran outside their provider (or the
 * layout wasn't rendered at all). The main route tree, which Next always invokes normally,
 * sidesteps that entirely.
 *
 * `playground` is deliberately absent — it is an unregistered, org-scoped dev sandbox, not part
 * of the `Modules` registry or this sidebar.
 *
 * `Dashboard` (the org root, `/orgs/[slug]`) is hardcoded above the `orgModules` loop rather
 * than registered in `Modules`, for the same reason `playground` is left out: it isn't a
 * settings-gated module: it's the scope root, already reachable without being toggleable.
 * Registering it as a real module would also pull it into the marketing page's module grid
 * and the docs section list, both of which key off `orgModules`.
 */

"use client";

import { LayoutDashboardIcon } from "lucide-react";
import { ReactNode } from "react";

import { NavCollapsible, NavItem, NavSection } from "@/components/nav/nav-section";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { orgModules, type OrganizationModuleId } from "@/lib/modules";
import { route } from "@/lib/routes";
import { D4HI3_Sidebar_Menu } from "@/modules/d4h-i3/components/sidebar-menu";
import { D4HNag_Sidebar_Menu } from "@/modules/d4h-nag/components/sidebar-menu";
import { D4H_Sidebar_Menu } from "@/modules/d4h/components/sidebar-menu";
import { Admin_Sidebar_Menu } from "@/modules/org-admin/components/sidebar-menu";
import { SkillTrack_Sidebar_Menu } from "@/modules/skill-track/components/sidebar-menu";

/**
 * Sub-pages for a module's `NavCollapsible`, keyed by module id. A module absent here — a
 * single page with nothing to expand into, e.g. `notes` (no sidebar-menu component at all) or
 * `skill-package-builder` (its one destination is the module's own root, so a collapsible
 * around it would just repeat the parent link) — renders as a plain `NavItem` instead.
 */
const MODULE_SIDEBAR: Partial<Record<OrganizationModuleId, ReactNode>> = {
    "org-admin": <Admin_Sidebar_Menu />,
    d4h: <D4H_Sidebar_Menu />,
    "d4h-i3": <D4HI3_Sidebar_Menu />,
    "d4h-nag": <D4HNag_Sidebar_Menu />,
    "skill-track": <SkillTrack_Sidebar_Menu />,
};

export function OrgSidebar_Modules() {
    const organization = useOrganization();
    // Skill Track's entries are each `<Protect>`-gated already (Packages, Checks/Reports,
    // Sessions); this hides the module itself from a caller who can't reach any of them. Most
    // roles hold `skillPackageSubscription: ["view"]`, but the I3 roles and `skills-author` don't,
    // so a member holding only those doesn't see Skill Track.
    const canViewSkillTrack = useHasPermission({ skillPackageSubscription: ["view"] });
    // Every D4H Attendance Reminders page needs `d4hNag: ["view"]`, which only owners and admins
    // hold, so the module is hidden from everyone else.
    const canViewD4HNag = useHasPermission({ d4hNag: ["view"] });

    return (
        <NavSection>
            <NavItem
                icon={<LayoutDashboardIcon />}
                label="Dashboard"
                href={route("/orgs/[slug]", { slug: organization.slug })}
            />
            {orgModules
                .filter((mod) => organization.isModuleEnabled(mod.id))
                .filter((mod) => mod.id !== "skill-track" || canViewSkillTrack)
                .filter((mod) => mod.id !== "d4h-nag" || canViewD4HNag)
                .map((mod) => {
                    const Icon = mod.icon;
                    const href = mod.href(organization.slug);
                    const subItems = MODULE_SIDEBAR[mod.id];

                    if (!subItems) {
                        return (
                            <NavItem key={mod.id} icon={<Icon />} label={mod.label} href={href} />
                        );
                    }

                    return (
                        <NavCollapsible key={mod.id} icon={<Icon />} label={mod.label} href={href}>
                            {subItems}
                        </NavCollapsible>
                    );
                })}
        </NavSection>
    );
}
