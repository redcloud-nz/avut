/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { NotEnabledError } from "@/lib/errors";

/**
 * Still wraps the page, unlike the org-scope admin, D4H, I3 and Skill Package Builder gates (which
 * render beside it): the team layout awaits `requireTeam` and passes an already-resolved org, so
 * this gate never waits on a fetch. The team layout and its gates convert together in step 4 of the
 * static-frames rollout (#487).
 */
export default function Team_SkillTrack_Layout(props: LayoutProps<"/teams/[slug]/skill-track">) {
    // The team layout provides the team's org, so this reads the org's `skill-track` setting.
    const organization = useOrganization();

    if (!organization.isModuleEnabled("skill-track")) {
        throw new NotEnabledError("The Skill Track module is not enabled for this organization.");
    }

    return props.children;
}
