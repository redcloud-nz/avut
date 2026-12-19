/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin/organization/--update
 */
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DynamicMarker } from "@/components/dynamic-marker";
import { AdminModule_UpdateOrganization_Content } from "@/modules/org-admin/components/organization/update-organization";

export const instant = true;

export default function AdminModule_OrganizationUpdate_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={0} />}>
                <AdminModule_UpdateOrganization_Content />
            </Suspense>
            <DynamicMarker />
        </Std.Page>
    );
}
