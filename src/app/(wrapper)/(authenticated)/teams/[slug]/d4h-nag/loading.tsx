/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-nag
 */

import { PageLoadingSpinner } from "@/components/ui/loading";

/**
 * Suspense boundary for navigations within the team-scope D4H Attendance Reminders module, as the
 * team D4H module's `loading.tsx` is. `d4h-nag/layout.tsx` does no blocking data fetch of its own
 * (synchronous `useOrganization()` and `useTeam()` checks), so this catches every page-to-page
 * navigation beneath it instead of leaving the previous page inert while the next one's data
 * resolves. See #212.
 */
export default function Team_D4HNag_LoadingPage() {
    return <PageLoadingSpinner />;
}
