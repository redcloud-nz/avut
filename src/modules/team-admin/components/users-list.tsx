/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useRouter } from "next/navigation";

import { Teams_TeamUsers_List } from "@/components/teams/team-users-list";
import { useTeam } from "@/hooks/use-team";

/**
 * Team admin's Users page (`/teams/[slug]/admin/users`): who has access to this team's space.
 * Names are plain text, since org admin's user pages may be out of reach here.
 */
export function TeamAdmin_Users_List() {
    const router = useRouter();
    const { id: teamId } = useTeam();

    return (
        <Teams_TeamUsers_List
            teamId={teamId}
            title="Users"
            linkPeople={false}
            // Replaces only the dialog's `?action=` entry, so Back still reaches this (now
            // not-found) page. Accepted.
            onSelfRevoked={() => router.replace("/user")}
        />
    );
}
