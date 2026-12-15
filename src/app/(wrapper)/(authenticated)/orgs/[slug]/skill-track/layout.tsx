/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track
 */

"use client";

import { useOrganization } from "@/hooks/use-organization";
import { NotEnabledError } from "@/lib/errors";

/**
 * Still wraps the page, unlike the admin, D4H, I3 and Skill Package Builder gates (which render
 * beside it): none of Skill Track's pages checks the module on the server, so a sibling gate would
 * render, and prefetch, a disabled module's page before throwing. It becomes a sibling in step 3
 * of the static-frames rollout (#552), when its pages gain that check.
 */
export default function SkillTrack_Layout(props: LayoutProps<"/orgs/[slug]/skill-track">) {
    const organization = useOrganization();

    if (!organization.isModuleEnabled("skill-track")) {
        throw new NotEnabledError("The Skill Track module is not enabled for this organization.");
    }

    return props.children;
}
