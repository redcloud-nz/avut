/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Suspense } from "react";

import { ClientOnly } from "@/components/client-only";
import { useOrganization } from "@/hooks/use-organization";
import { NotEnabledError } from "@/lib/errors";
import type { OrganizationModuleId } from "@/lib/modules";

/**
 * Throws `NotEnabledError` with `message` unless `moduleId` is usable in the current organization
 * (`OrganizationClient.isModuleEnabled`). Renders nothing.
 *
 * A module's layout renders it beside the page, not around it: `{children}<OrganizationModuleGate
 * … />`. `useOrganization()` suspends until the org context resolves, so a gate wrapping the page
 * would hold it back with it. As a sibling it throws into the org segment's `error.tsx` once it
 * knows, and the page renders meanwhile. So use it only where nothing renders that the gate
 * refuses: every page under the layout fetches nothing, or returns `null` on the server when
 * `isOrganizationModuleUsable` says the module is off, or the module is `alwaysOn`.
 *
 * Browser-only: on the server it would suspend the layout on the org promise.
 */
export function OrganizationModuleGate({
    moduleId,
    message,
}: {
    moduleId: OrganizationModuleId;
    /** The `NotEnabledError` message the org segment's `error.tsx` shows. */
    message: string;
}) {
    return (
        <ClientOnly>
            <Suspense fallback={null}>
                <ModuleCheck moduleId={moduleId} message={message} />
            </Suspense>
        </ClientOnly>
    );
}

function ModuleCheck({ moduleId, message }: { moduleId: OrganizationModuleId; message: string }) {
    const organization = useOrganization();

    if (!organization.isModuleEnabled(moduleId)) throw new NotEnabledError(message);

    return null;
}
