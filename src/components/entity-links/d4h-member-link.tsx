/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { route } from "@/lib/routes";
import { D4HMemberRef } from "@/lib/schemas/d4h/member";

import { EntityLink } from "./entity-link";
import { useOwnD4HTeamSlug } from "./use-own-d4h-team-slug";

export type D4HMemberLinkProps = {
    /**
     * A `null` name means the member isn't in the team's member list (retired, or the list failed
     * to load), so there's no page to link to: it renders as plain `Member #<id>`.
     */
    member: Omit<D4HMemberRef, "name"> & { name: string | null };
};

/**
 * Links a D4H member to its page in the current team when the member belongs to the team's linked
 * D4H team; anywhere else (org scope, another team) the name is plain text.
 */
export function D4HMemberLink({ member }: D4HMemberLinkProps) {
    const teamSlug = useOwnD4HTeamSlug(member.owner.id);

    if (member.name === null) return <>Member #{member.id}</>;
    if (teamSlug === null) return <>{member.name}</>;

    return (
        <EntityLink
            href={route("/teams/[slug]/d4h/members/[member_id]", {
                slug: teamSlug,
                member_id: String(member.id),
            })}
            title={member.name}
            type="D4H Member"
        />
    );
}
