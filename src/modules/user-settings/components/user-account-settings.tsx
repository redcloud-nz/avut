/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { sessionQueryOptions } from "@/client/auth-queries";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    DataItem,
    DataItemAction,
    DataItemTitle,
    DataItemValue,
    DataList,
} from "@/components/ui/data-item";

import { UserSettings_ActiveSessions_Card } from "./active-sessions";
import { UserProfile_ChangePassword_Dialog } from "./change-password";
import { UserSettings_CloseAccount_Dialog } from "./close-account";
import { UserSettings_LinkedAccounts_Card } from "./linked-accounts";
import { UserSettings_Profile_Card } from "./user-profile";

export function UserSettings_Account() {
    const { data: session } = useSuspenseQuery(sessionQueryOptions());

    if (!session) {
        return <Alert variant="destructive">No user data available</Alert>;
    }

    return (
        <div className="space-y-4">
            <UserSettings_Profile_Card session={session} />
            <Card>
                <CardHeader>
                    <CardTitle>Security</CardTitle>
                    <CardDescription>Manage your security settings</CardDescription>
                </CardHeader>
                <CardContent>
                    <DataList>
                        <DataItem>
                            <DataItemTitle>Password</DataItemTitle>
                            <DataItemValue>********</DataItemValue>
                            <DataItemAction>
                                <UserProfile_ChangePassword_Dialog />
                            </DataItemAction>
                        </DataItem>
                    </DataList>
                </CardContent>
            </Card>
            <UserSettings_LinkedAccounts_Card />
            <UserSettings_ActiveSessions_Card />
            <Card>
                <CardHeader>
                    <CardTitle>Close Account</CardTitle>
                    <CardDescription>
                        Stop using AVUT and have your account deleted.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <DataList>
                        <DataItem>
                            <DataItemTitle>Account</DataItemTitle>
                            <DataItemValue>{session.user.email}</DataItemValue>
                            <DataItemAction>
                                <UserSettings_CloseAccount_Dialog email={session.user.email} />
                            </DataItemAction>
                        </DataItem>
                    </DataList>
                </CardContent>
            </Card>
        </div>
    );
}
