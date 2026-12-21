/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`), reading the team's org
 * from the team layout's context. Every page here returns `null` on the server when
 * `isTeamModuleUsable` says the module is off, so nothing renders that the gate refuses.
 */
export default function Team_SkillTrack_Layout(props: LayoutProps<"/teams/[slug]/skill-track">) {
    return (
        <>
            {props.children}
            <OrganizationModuleGate
                moduleId="skill-track"
                message="The Skill Track module is not enabled for this organisation."
            />
        </>
    );
}
