/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`). Every page here fetches
 * nothing, or returns `null` on the server when `isOrganizationModuleUsable` says the module is
 * off, so nothing renders that the gate refuses.
 */
export default function D4H_Layout(props: LayoutProps<"/orgs/[slug]/d4h">) {
    return (
        <>
            {props.children}
            <OrganizationModuleGate
                moduleId="d4h"
                message="The D4H module is not enabled for this organisation."
            />
        </>
    );
}
