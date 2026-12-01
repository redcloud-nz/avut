/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin
 */

"use client";

import { Suspense } from "react";

import { ClientOnly } from "@/components/client-only";
import { useOrganization } from "@/hooks/use-organization";
import { NotEnabledError } from "@/lib/errors";

/**
 * The module gate renders beside the page, not around it. `useOrganization()` suspends until the
 * org context resolves, so a gate wrapping `children` would hold the page back with it; as a
 * sibling it throws `NotEnabledError` into the org segment's `error.tsx` once it knows, and the
 * page renders meanwhile. `org-admin` is `alwaysOn`, so no page here needs a server check.
 *
 * Browser-only: on the server it would suspend the layout on the org promise.
 */
export default function Admin_Layout(props: LayoutProps<"/orgs/[slug]/admin">) {
    return (
        <>
            {props.children}
            <ClientOnly>
                <Suspense fallback={null}>
                    <ModuleGate />
                </Suspense>
            </ClientOnly>
        </>
    );
}

function ModuleGate() {
    const organization = useOrganization();

    if (!organization.isModuleEnabled("org-admin")) {
        throw new NotEnabledError("The Admin module is not enabled for this organization.");
    }

    return null;
}
