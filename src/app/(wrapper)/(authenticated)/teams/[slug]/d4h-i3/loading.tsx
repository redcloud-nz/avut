/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3
 */

import { PageLoadingSpinner } from "@/components/ui/loading";

/**
 * Suspense boundary for navigations within the team-scope D4H I3 module, as the org module's
 * `loading.tsx` is. `d4h-i3/layout.tsx` does no blocking data fetch of its own (synchronous
 * `useOrganization()` and `useTeam()` checks), so this catches every page-to-page navigation
 * beneath it instead of leaving the previous page inert while the next one's data resolves.
 * See #212.
 */
export default function Team_D4HI3_LoadingPage() {
    return <PageLoadingSpinner />;
}
