/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag
 */

"use client";

import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { useOrganization } from "@/hooks/use-organization";
import { useTeam } from "@/hooks/use-team";
import { NotEnabledError } from "@/lib/errors";

/**
 * Still wraps the page, unlike the org-scope gates (which render beside it): the team layout
 * awaits `requireTeam` and passes an already-resolved org, so this gate never waits on a fetch.
 * The team layout and its gates convert together in step 4 of the static-frames rollout (#487).
 */
export default function Team_D4HNag_Layout(props: LayoutProps<"/teams/[slug]/d4h-nag">) {
    // The team layout provides the team's org, so this reads the org's `d4h-nag` setting.
    const organization = useOrganization();
    const team = useTeam();

    if (!organization.isModuleEnabled("d4h-nag")) {
        throw new NotEnabledError(
            "The D4H Attendance Reminders module is not enabled for this organisation. It needs the D4H module turned on too.",
        );
    }

    // The not-linked state is a UX state, not access control: the procedures are the check. Each
    // page also returns `null` server-side when the team is unlinked, so this is what renders.
    if (!team.d4h) {
        return (
            <TeamD4H_NotLinked description="Reminders go to the linked D4H team's members about its exercises, so they can't be set up until the team is linked." />
        );
    }

    return props.children;
}
