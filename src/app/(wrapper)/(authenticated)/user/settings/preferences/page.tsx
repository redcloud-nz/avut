/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/settings/preferences
 */

import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DynamicMarker } from "@/components/dynamic-marker";
import { UserSettings_PreferencesContent } from "@/modules/user-settings/components/user-settings-content";

export const instant = true;

/**
 * Reads only the user's settings, which the authenticated layout already loads (context), so
 * there's no loader: the content suspends on the layout's promise.
 */
export default function UserSettings_Preferences_Page() {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Preferences"
                        breadcrumbs={0}
                        mainCards={2}
                        secondaryCards={0}
                    />
                }
            >
                <UserSettings_PreferencesContent />
            </Suspense>
            <DynamicMarker />
        </Std.Page>
    );
}
