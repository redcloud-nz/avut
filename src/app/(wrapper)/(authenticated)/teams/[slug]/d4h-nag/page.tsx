/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

// The team layout's title template adds the team's name.
export const metadata: Metadata = {
    title: `Rules ${TITLE_SEPARATOR} D4H Attendance Reminders`,
};

/** The team's reminder rules. A placeholder until the team rules list lands (#611). */
export default async function Team_D4HNag_Rules_Page(props: PageProps<"/teams/[slug]/d4h-nag">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout.
    const { team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-nag"))) return null;

    return <Std.ScrollContainer />;
}
