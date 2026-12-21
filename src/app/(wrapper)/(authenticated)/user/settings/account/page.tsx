/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/settings/account
 */

import { Suspense } from "react";

import { Saratoga } from "@/components/blocks/saratoga";
import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DynamicMarker } from "@/components/dynamic-marker";
import { UserSettings_Account } from "@/modules/user-settings/components/user-account-settings";

export const instant = true;

/**
 * Reads only the session (the authenticated layout's promise), and its cards fetch their own
 * lists in the browser, so there's no loader: the content suspends on the session.
 */
export default function UserSettings_Account_Page() {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Account"
                        breadcrumbs={0}
                        mainCards={5}
                        secondaryCards={0}
                    />
                }
            >
                <Saratoga.Root>
                    <Saratoga.Header>
                        <Saratoga.Title>Account</Saratoga.Title>
                    </Saratoga.Header>
                    <Saratoga.Columns>
                        <Saratoga.Column slot="main">
                            <UserSettings_Account />
                        </Saratoga.Column>
                        <Saratoga.Column slot="secondary" />
                    </Saratoga.Columns>
                </Saratoga.Root>
            </Suspense>
            <DynamicMarker />
        </Std.Page>
    );
}
