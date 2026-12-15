/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]
 */

import { Metadata } from "next";

import { ScopeShell } from "@/components/nav/scope-shell";
import { SidebarMenuBoundary } from "@/components/nav/sidebar-menu-boundary";
import { TeamSidebar_Modules } from "@/components/nav/team-sidebar-modules";
import { OrganizationProvider } from "@/hooks/use-organization";
import { TeamProvider } from "@/hooks/use-team";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { getTeamBySlug } from "@/server/cache/team";
import { resolveModuleFlags } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

// NOTE: metadata generation deliberately uses the plain cached lookup rather than `requireTeam`,
// as the org layout does: `generateMetadata` must not redirect. The entry gate lives in the layout
// below, which is what actually gates rendering.
export async function generateMetadata(props: LayoutProps<"/teams/[slug]">): Promise<Metadata> {
    const { slug } = await props.params;
    const team = await getTeamBySlug(slug);

    return {
        title: {
            template: `%s ${TITLE_SEPARATOR} ${team.name} | AVUT`,
            default: team.name,
        },
    };
}

export default async function Team_Layout(props: LayoutProps<"/teams/[slug]">) {
    const { slug } = await props.params;
    const { team, organization, settings, roles } = await requireTeam(slug);
    const moduleFlags = await resolveModuleFlags();

    // Still awaits `requireTeam` (converting it and its module gates is #487). It has already
    // loaded the org's data, so that goes to `OrganizationProvider` as an already-resolved promise,
    // which `useOrganization` uses as its queries' `initialData`. The team itself goes to
    // `TeamProvider` as a prop, which `useTeam` returns without a query.
    return (
        <OrganizationProvider
            context={Promise.resolve({ organization, settings, roles, moduleFlags })}
        >
            <TeamProvider team={team} teamSlug={slug}>
                {/* The team scope's frame. The team's name is already loaded, so the switcher
                    shows it at once. */}
                <ScopeShell
                    current={{ scope: "team", label: team.name }}
                    menu={
                        <SidebarMenuBoundary>
                            <TeamSidebar_Modules />
                        </SidebarMenuBoundary>
                    }
                >
                    {props.children}
                </ScopeShell>
            </TeamProvider>
        </OrganizationProvider>
    );
}
