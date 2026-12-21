/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]
 */

import { Metadata } from "next";
import { connection } from "next/server";

import { ScopeShell } from "@/components/nav/scope-shell";
import { ScopeSwitcher_TeamName } from "@/components/nav/scope-switcher";
import { SidebarMenuBoundary } from "@/components/nav/sidebar-menu-boundary";
import { TeamSidebar_Modules } from "@/components/nav/team-sidebar-modules";
import { OrganizationProvider, type OrganizationContextData } from "@/hooks/use-organization";
import { TeamProvider } from "@/hooks/use-team";
import { TITLE_SEPARATOR } from "@/lib/constants";
import type { TeamData } from "@/lib/schemas/team";
import { getTeamBySlug } from "@/server/cache/team";
import { resolveModuleFlags } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

// NOTE: metadata generation deliberately uses the plain cached lookup rather than `requireTeam`,
// as the org layout does: `generateMetadata` must not redirect. The entry gate is the layout's
// context promise below and each page's own `requireTeam` call.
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

/**
 * The team scope's layout and frame. Nothing here awaits, as in the org layout: `requireTeam` goes
 * down as a promise, its org part through `OrganizationProvider` and the team through
 * `TeamProvider`, and only their readers wait for it (the switcher's label, the menu, the module
 * gates and the page). When it rejects (an unknown or inactive team, no `TeamUser` grant), the
 * label and the menu fall back in place and `not-found.tsx` shows inside the frame. That relies on
 * every team page's loader awaiting `requireTeam(slug)` first: with no blocking layout above them,
 * those calls are the entry gate that keeps a refused viewer from the page's content.
 */
export default function Team_Layout(props: LayoutProps<"/teams/[slug]">) {
    const context = resolveTeamContext(props.params);
    const teamSlug = props.params.then(({ slug }) => slug);

    return (
        <OrganizationProvider context={context.then(({ team: _team, ...org }) => org)}>
            <TeamProvider team={context.then(({ team }) => team)} teamSlug={teamSlug}>
                <ScopeShell
                    current={{ scope: "team", label: <ScopeSwitcher_TeamName /> }}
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

/**
 * Not awaited by the layout. `requireTeam` is the entry gate (it rejects with `notFound()` unless
 * the team is Active and the viewer holds a grant on it), and it loads the team's org, settings
 * and the viewer's roles to do it, so passing them on costs nothing. It's `cache()`d per request,
 * so the page's own call shares the lookup. Module-flag evaluation needs request time, hence
 * `connection()`.
 */
async function resolveTeamContext(
    params: LayoutProps<"/teams/[slug]">["params"],
): Promise<OrganizationContextData & { team: TeamData }> {
    const { slug } = await params;
    // Side by side: neither needs the other.
    const [{ team, organization, settings, roles }, moduleFlags] = await Promise.all([
        requireTeam(slug),
        connection().then(() => resolveModuleFlags()),
    ]);
    return { team, organization, settings, roles, moduleFlags };
}
