/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag
 */

import { OrganizationModuleGate } from "@/components/organization-module-gate";

/**
 * The module gate renders beside the page (see `OrganizationModuleGate`), reading the team's org
 * from the team layout's context. Every page here returns `null` on the server when
 * `isTeamModuleUsable` says the module is off, so nothing renders that the gate refuses.
 *
 * An unlinked team is each page's to show: its loader renders the not-linked state
 * (`team-d4h-not-linked.tsx`) in its frame.
 */
export default function Team_D4HNag_Layout(props: LayoutProps<"/teams/[slug]/d4h-nag">) {
    return (
        <>
            {props.children}
            <OrganizationModuleGate
                moduleId="d4h-nag"
                message="The D4H Attendance Reminders module is not enabled for this organisation. It needs the D4H module turned on too."
            />
        </>
    );
}
