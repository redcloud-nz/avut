/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { parseAsStringLiteral, useQueryState } from "nuqs";
import { RefObject } from "react";

import { OrganizationRoles_UpdateMemberRoles_Dialog } from "@/components/organization-roles/update-member-roles";
import { RecordCardEditButton } from "@/components/ui/record-card-actions";
import { hasOwnerRole } from "@/lib/permissions";
import { OrganizationRole } from "@/lib/schemas/organization-role";
import { type AuthOrganizationMember } from "@/server/auth";

/**
 * The User card's pencil and the `?action=update` dialog it opens. `primary` on the page's
 * primary record card, so ⌥E opens it.
 */
export function AdminModule_UpdateUser_Dialog({
    organizationUser,
    primary = false,
    triggerRef,
}: {
    organizationUser: AuthOrganizationMember;
    primary?: boolean;
    /** Ref on the pencil, for the page's other dialogs to return focus to. */
    triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
    const [action, setAction] = useQueryState("action", parseAsStringLiteral(["update"] as const));

    function handleOpenChange(open: boolean) {
        void setAction(open ? "update" : null, { history: open ? "push" : "replace" });
    }

    return (
        <>
            <RecordCardEditButton
                ref={triggerRef}
                label="Edit user roles"
                category="Users"
                primary={primary}
                // What `DialogTrigger` used to set: the hotkey skips its click while it's open.
                aria-haspopup="dialog"
                aria-expanded={action === "update"}
                onClick={() => handleOpenChange(true)}
            />
            <OrganizationRoles_UpdateMemberRoles_Dialog
                open={action === "update"}
                onOpenChange={handleOpenChange}
                returnFocusRef={triggerRef}
                member={{
                    userId: organizationUser.userId,
                    name: organizationUser.user.name,
                    // `formDefaults` drops `owner` (granted and revoked separately) and any role
                    // another held role already covers.
                    roles: OrganizationRole.formDefaults(organizationUser.role),
                    isOwner: hasOwnerRole(organizationUser.role),
                }}
            />
        </>
    );
}
