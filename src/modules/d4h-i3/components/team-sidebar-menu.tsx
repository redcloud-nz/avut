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
 * Nested pages for the D4H I3 module's `NavCollapsible` section in team scope — not a
 * standalone sidebar group.
 */
export function D4HI3_Team_Sidebar_Menu() {
    const slug = useTeamSlug();
    const team = useTeam();

    // Unlinked: just the section's own link, whose page explains.
    if (!team.d4h) return null;

    return (
        <>
            <Protect permissions={{ i3Item: ["issue"] }}>
                <NavSubItem
                    label="Issue"
                    href={route("/teams/[slug]/d4h-i3/forms/issue-items", { slug })}
                />
            </Protect>
            <Protect permissions={{ i3Item: ["return"] }}>
                <NavSubItem
                    label="Return"
                    href={route("/teams/[slug]/d4h-i3/forms/return-items", { slug })}
                />
            </Protect>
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
            <Protect permissions={{ i3Template: ["view"] }}>
                <NavSubItem
                    label="Templates"
                    href={route("/teams/[slug]/d4h-i3/templates", { slug })}
                />
            </Protect>
            <Protect permissions={{ i3Audit: ["view"] }}>
                <NavSubItem
                    label="Audit Campaigns"
                    href={route("/teams/[slug]/d4h-i3/audit-campaigns", { slug })}
                />
                <NavSubItem label="Audits" href={route("/teams/[slug]/d4h-i3/audits", { slug })} />
            </Protect>
        </>
    );
}
