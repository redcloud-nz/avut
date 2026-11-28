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
 * Nested pages for the D4H I3 module's `NavCollapsible` section in team scope — not a
 * standalone sidebar group.
 */
export function D4HI3_Team_Sidebar_Menu() {
    const slug = useTeamSlug();

    return (
        <>
            <Protect permissions={{ i3Item: ["view"] }}>
                <NavSubItem
                    label="Issued Types"
                    href={route("/teams/[slug]/d4h-i3/issued-types", { slug })}
                />
            </Protect>
            <Protect permissions={{ i3Bundle: ["view"] }}>
                <NavSubItem
                    label="Bundles"
                    href={route("/teams/[slug]/d4h-i3/bundles", { slug })}
                />
            </Protect>
        </>
    );
}
