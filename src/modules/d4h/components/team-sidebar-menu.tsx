/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { NavSubItem } from "@/components/nav/nav-section";
import { Protect } from "@/components/protect";
import { useTeamSlug } from "@/hooks/use-team";
import { route } from "@/lib/routes";

/**
 * Nested pages for the D4H module's `NavCollapsible` section in team scope — not a standalone
 * sidebar group. The section's own link is the team's D4H overview.
 */
export function D4H_Team_Sidebar_Menu() {
    const slug = useTeamSlug();

    return (
        <Protect permissions={{ d4hEquipment: ["view"] }}>
            <NavSubItem label="Members" href={route("/teams/[slug]/d4h/members", { slug })} />
        </Protect>
    );
}
