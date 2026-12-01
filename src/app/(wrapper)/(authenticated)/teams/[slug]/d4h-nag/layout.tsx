/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag
 */

"use client";

import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { useTeam } from "@/hooks/use-team";
import { D4HNag_ModuleGate } from "@/modules/d4h-nag/components/d4h-nag-module-gate";

export default function Team_D4HNag_Layout(props: LayoutProps<"/teams/[slug]/d4h-nag">) {
    const team = useTeam();

    // The team layout provides the team's org, so the gate reads the org's `d4h-nag` setting.
    // The not-linked state is a UX state, not access control: the procedures are the check. Each
    // page also returns `null` server-side when the team is unlinked, so this is what renders.
    return (
        <D4HNag_ModuleGate>
            {team.d4h ? (
                props.children
            ) : (
                <TeamD4H_NotLinked description="Reminders go to the linked D4H team's members about its exercises, so they can't be set up until the team is linked." />
            )}
        </D4HNag_ModuleGate>
    );
}
