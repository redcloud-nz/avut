/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`). Every page here fetches
 * nothing, or returns `null` on the server when `isOrganizationModuleUsable` says the module is
 * off, so nothing renders that the gate refuses.
 */
export default function D4HI3_Layout(props: LayoutProps<"/orgs/[slug]/d4h-i3">) {
    return (
        <>
            {props.children}
            <OrganizationModuleGate
                moduleId="d4h-i3"
                message="The D4H I3 module is not enabled for this organisation. It needs the D4H module turned on too."
            />
        </>
    );
}
