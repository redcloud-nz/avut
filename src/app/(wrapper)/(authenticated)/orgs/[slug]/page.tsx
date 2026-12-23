/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]
 */

import { Suspense } from "react";

import { Std } from "@/components/blocks/std";
import { DynamicMarker } from "@/components/dynamic-marker";
import { GlyphPage } from "@/components/glyph-page";
import {
    Organization_Dashboard_Content,
    Organization_Dashboard_Skeleton,
} from "@/components/organization/dashboard-content";

export const instant = true;

/**
 * Every card on the dashboard is gated, so each loads in the browser, and the rest reads only the
 * org (`useOrganization()`, the org layout's promise). So there's no loader: the content suspends
 * on the org.
 */
export default function Organization_Index_Page() {
    return (
        <>
            <GlyphPage />
            <Std.Page>
                <Suspense fallback={<Organization_Dashboard_Skeleton />}>
                    <Organization_Dashboard_Content />
                </Suspense>
                <DynamicMarker />
            </Std.Page>
        </>
    );
}
