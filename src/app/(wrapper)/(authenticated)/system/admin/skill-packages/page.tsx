/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/skill-packages
 */

import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { SystemAdmin_SkillPackageImport_Content } from "@/modules/system-admin/components/skill-packages/skill-package-import-content";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const instant = true;

export const metadata = {
    title: `Skill Packages`,
};

export default function SystemAdmin_SkillPackages_Page() {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Skill Packages"
                        breadcrumbs={0}
                        mainCards={1}
                        secondaryCards={0}
                    />
                }
            >
                <SystemAdmin_SkillPackages_Loader />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first; then the import's target organisations. */
async function SystemAdmin_SkillPackages_Loader() {
    await requireSystemAdmin();

    prefetch(trpc.organizations.listOrganizations.queryOptions());

    return (
        <HydrateClient>
            <SystemAdmin_SkillPackageImport_Content />
        </HydrateClient>
    );
}
