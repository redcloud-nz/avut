/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { NavSubItem } from "@/components/nav/nav-section";
import { Protect } from "@/components/protect";
import { useTeam, useTeamSlug } from "@/hooks/use-team";
import { route } from "@/lib/routes";

/**
 * Nested pages for the D4H module's `NavCollapsible` section in team scope — not a standalone
 * sidebar group. The section's own link is the team's D4H overview.
 */
export function D4H_Team_Sidebar_Menu() {
    const slug = useTeamSlug();
    const team = useTeam();

    // Unlinked: just the section's own link, whose page explains.
    if (!team.d4h) return null;

    return (
        <>
            <NavSubItem label="Team" href={route("/teams/[slug]/d4h/team", { slug })} />
            <Protect permissions={{ d4hEquipment: ["view"] }}>
                <NavSubItem label="Members" href={route("/teams/[slug]/d4h/members", { slug })} />
                <NavSubItem
                    label="Equipment Categories"
                    href={route("/teams/[slug]/d4h/categories", { slug })}
                />
                <NavSubItem
                    label="Equipment Brands"
                    href={route("/teams/[slug]/d4h/brands", { slug })}
                />
            </Protect>
            <Protect permissions={{ d4hTask: ["view"] }}>
                <NavSubItem label="Tasks" href={route("/teams/[slug]/d4h/tasks", { slug })} />
            </Protect>
        </>
    );
}
