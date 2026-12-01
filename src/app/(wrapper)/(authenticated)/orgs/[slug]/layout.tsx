/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]
 */

import { Metadata } from "next";
import { connection } from "next/server";

import { OrgSidebar_Modules } from "@/components/nav/org-sidebar-modules";
import { SidebarPortal } from "@/components/nav/sidebar-portal";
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
 * The org scope's layout. Nothing here awaits: the org scope goes down as a promise of its data,
 * and only `useOrganization()`'s callers wait for it (the menu, the module gates and the page).
 */
export default function Organization_Layout(props: LayoutProps<"/orgs/[slug]">) {
    return (
        <OrganizationProvider context={resolveOrganizationContext(props.params)}>
            {/*
             * Portals into the sidebar shell in `(authenticated)/layout.tsx` — see
             * `sidebar-portal.tsx` for why this isn't a `@sidebar` parallel route.
             */}
            <SidebarPortal>
                <OrgSidebar_Modules />
            </SidebarPortal>
            {props.children}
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
