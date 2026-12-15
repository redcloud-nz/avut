/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { usePreferences } from "@/hooks/use-preferences";
import type { OrganizationInvitationData } from "@/lib/schemas/organization-invitation";

/** When a pending invitation expires, or a badge once it has. For a `Ranger` list's Expires column. */
export function InvitationExpiry({ invitation }: { invitation: OrganizationInvitationData }) {
    const { formatDateTime } = usePreferences();
    // As of when the row was first shown.
    const [now] = useState(() => Date.now());

    if (new Date(invitation.expiresAt).getTime() <= now) {
        return <Badge variant="secondary">Expired</Badge>;
    }
    return (
        <>
            {/* Stacked under the email on a narrow page, where there are no headers. */}
            <span className="@xl:hidden">Expires </span>
            {formatDateTime(invitation.expiresAt)}
        </>
    );
}
