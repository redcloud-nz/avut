/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`). Every page here returns
 * `null` on the server when `isOrganizationModuleUsable` says the module is off, so nothing renders
 * that the gate refuses.
 */
export default function SkillTrack_Layout(props: LayoutProps<"/orgs/[slug]/skill-track">) {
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
