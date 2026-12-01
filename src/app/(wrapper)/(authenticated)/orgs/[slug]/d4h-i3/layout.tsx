/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3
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
 * page renders meanwhile. Every page here fetches nothing, or returns `null` on the server when
 * `isOrganizationModuleUsable` says the module is off, so nothing renders that the gate refuses.
 *
 * Browser-only: on the server it would suspend the layout on the org promise.
 */
export default function D4HI3_Layout(props: LayoutProps<"/orgs/[slug]/d4h-i3">) {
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

    if (!organization.isModuleEnabled("d4h-i3")) {
        throw new NotEnabledError(
            "The D4H I3 module is not enabled for this organization. It needs the D4H module turned on too.",
        );
    }

    return null;
}
