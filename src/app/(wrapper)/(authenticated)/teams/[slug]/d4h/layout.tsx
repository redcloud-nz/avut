/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h
 */

"use client";

import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { useOrganization } from "@/hooks/use-organization";
import { useTeam } from "@/hooks/use-team";
import { NotEnabledError } from "@/lib/errors";

/**
 * Still wraps the page, unlike the org-scope admin, D4H, I3 and Skill Package Builder gates (which
 * render beside it): the team layout awaits `requireTeam` and passes an already-resolved org, so
 * this gate never waits on a fetch. The team layout and its gates convert together in step 4 of the
 * static-frames rollout (#487).
 */
export default function Team_D4H_Layout(props: LayoutProps<"/teams/[slug]/d4h">) {
    // The team layout provides the team's org, so this reads the org's `d4h` setting.
    const organization = useOrganization();
    const team = useTeam();

    if (!organization.isModuleEnabled("d4h")) {
        throw new NotEnabledError("The D4H module is not enabled for this organization.");
    }

    // A UX state, not access control: the procedures are the check. Each page also returns
    // `null` server-side when the team is unlinked, so this is what renders.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    return props.children;
}
