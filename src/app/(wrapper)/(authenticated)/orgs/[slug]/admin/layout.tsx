/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`). `org-admin` is
 * `alwaysOn`, so no page here needs a server check.
 */
export default function Admin_Layout(props: LayoutProps<"/orgs/[slug]/admin">) {
    return (
        <>
            {props.children}
            <OrganizationModuleGate
                moduleId="org-admin"
                message="The Admin module is not enabled for this organisation."
            />
        </>
    );
}
