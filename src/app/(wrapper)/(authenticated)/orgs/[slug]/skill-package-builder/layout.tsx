/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/skill-package-builder
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`). Every page here returns
 * `null` on the server when `isOrganizationModuleUsable` says the module is off, so nothing
 * renders that the gate refuses.
 */
export default function SkillPackageBuilder_Layout(
    props: LayoutProps<`/orgs/[slug]/skill-package-builder`>,
) {
    return (
        <>
            {props.children}
            <OrganizationModuleGate
                moduleId="skill-package-builder"
                message="The Skill Package Builder module is not enabled for this organisation."
            />
        </>
    );
}
