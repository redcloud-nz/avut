/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]
 */

import { Metadata } from "next";
import { connection } from "next/server";

import { OrgSidebar_Modules } from "@/components/nav/org-sidebar-modules";
import { ScopeShell } from "@/components/nav/scope-shell";
import { ScopeSwitcher_OrganizationName } from "@/components/nav/scope-switcher";
import { SidebarMenuBoundary } from "@/components/nav/sidebar-menu-boundary";
import { OrganizationProvider, type OrganizationContextData } from "@/hooks/use-organization";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { resolveModuleFlags } from "@/server/module-flags";
import { requireOrganization } from "@/server/organization-access";

// NOTE: metadata generation deliberately uses the plain cached lookup rather than
// `requireOrganization` — `generateMetadata` must not redirect. The access check is the
// layout's context promise below, which rejects into whichever reader unwraps it.
export async function generateMetadata(props: LayoutProps<"/orgs/[slug]">): Promise<Metadata> {
    const { slug } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    return {
        title: {
            template: `%s ${TITLE_SEPARATOR} ${organization.name} | AVUT`,
            default: organization.name,
        },
    };
}

/**
 * The org scope's layout and frame. Nothing here awaits: the org scope goes down as a promise of
 * its data, and only `useOrganization()`'s callers wait for it (the switcher's label, the menu,
 * the module gates and the page). The menu renders on the server, inside the scope's own
 * provider; when the promise rejects (an unknown org, a non-member), the label and the menu fall
 * back in place and the page's own `not-found.tsx` shows inside the frame.
 */
export default function Organization_Layout(props: LayoutProps<"/orgs/[slug]">) {
    return (
        <OrganizationProvider context={resolveOrganizationContext(props.params)}>
            <ScopeShell
                current={{ scope: "organization", label: <ScopeSwitcher_OrganizationName /> }}
                menu={
                    <SidebarMenuBoundary>
                        <OrgSidebar_Modules />
                    </SidebarMenuBoundary>
                }
            >
                {props.children}
            </ScopeShell>
        </OrganizationProvider>
    );
}

/**
 * Not awaited by the layout. `requireOrganization` is the membership check (a non-member or an
 * unknown slug rejects with `notFound()`, which reaches whichever reader unwraps it), and it loads
 * the org, its settings and the current user's roles to do it, so passing them on costs nothing.
 * It's `cache()`d per request, so a page that calls it too shares the lookup. Module-flag
 * evaluation needs request time (`Math.random()`), hence `connection()`.
 */
async function resolveOrganizationContext(
    params: LayoutProps<"/orgs/[slug]">["params"],
): Promise<OrganizationContextData> {
    const { slug } = await params;
    // Side by side: neither needs the other.
    const [{ organization, settings, roles }, moduleFlags] = await Promise.all([
        requireOrganization(slug),
        connection().then(() => resolveModuleFlags()),
    ]);
    return { organization, settings, roles, moduleFlags };
}
