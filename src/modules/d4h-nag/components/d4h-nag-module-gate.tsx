/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Suspense } from "react";

import { ClientOnly } from "@/components/client-only";
import { useOrganization } from "@/hooks/use-organization";
import { NotEnabledError } from "@/lib/errors";

/**
 * Throws `NotEnabledError` unless the D4H Attendance Reminders module is usable in the current
 * organization (its `d4h-nag-module` flag is on for this deployment, and the org has the module
 * and the D4H module it requires enabled). Renders nothing.
 *
 * Rendered beside the page, not around it: `useOrganization()` suspends until the org context
 * resolves, so a gate wrapping the page would hold it back with it. As a sibling it throws into
 * the org segment's `error.tsx` once it knows, and the page renders meanwhile. Each page returns
 * `null` on the server when `isOrganizationModuleUsable` says the module is off, so nothing
 * renders that the gate refuses. Browser-only: on the server it would suspend on the org promise.
 */
export function D4HNag_ModuleGate() {
    return (
        <ClientOnly>
            <Suspense fallback={null}>
                <ModuleCheck />
            </Suspense>
        </ClientOnly>
    );
}

function ModuleCheck() {
    const organization = useOrganization();

    if (!organization.isModuleEnabled("d4h-nag")) {
        throw new NotEnabledError(
            "The D4H Attendance Reminders module is not enabled for this organization. It needs the D4H module turned on too.",
        );
    }

    return null;
}
