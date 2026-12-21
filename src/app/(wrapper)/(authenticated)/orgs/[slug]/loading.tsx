/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]
 */

import { PageLoadingSpinner } from "@/components/ui/loading";

/**
 * Suspense boundary for navigations *into* this organization from elsewhere, such as cross-org
 * navigation. `orgs/[slug]/layout.tsx` itself awaits nothing: the org arrives as a promise that
 * only `useOrganization()`'s callers wait on, inside the frame. What this *does* catch: any nested
 * layout or page below this folder that suspends and has no closer boundary of its own, which is
 * where an unconverted page's wait lands. See issue #212.
 */
export default function Organization_LoadingPage() {
    return <PageLoadingSpinner />;
}
