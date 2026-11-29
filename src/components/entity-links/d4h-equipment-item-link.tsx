/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { D4HItemRef } from "@/components/d4h/d4h-item-ref";
import { route } from "@/lib/routes";
import { D4HEquipmentItemRef } from "@/lib/schemas/d4h/equipment-item";
import { D4HMemberRef } from "@/lib/schemas/d4h/member";

import { EntityLink } from "./entity-link";
import { useOwnD4HTeamSlug } from "./use-own-d4h-team-slug";

export type D4HEquipmentItemLinkProps = {
    item: D4HEquipmentItemRef;
    /** Link text in place of the ref, for call sites that hold a ready-made label and no ref. */
    label?: string;
    /**
     * The member the link is shown under, for the member-scoped page (the member in its
     * breadcrumbs). Ignored when the item belongs to another team than the member's: that page
     * would look the item up under the member's team.
     */
    member?: Pick<D4HMemberRef, "id" | "owner">;
};

/**
 * Links a D4H equipment item to its page in the current team when the item belongs to the team's
 * linked D4H team; anywhere else (org scope, another team) the text is plain.
 */
export function D4HEquipmentItemLink({ item, label, member }: D4HEquipmentItemLinkProps) {
    const teamSlug = useOwnD4HTeamSlug(item.owner.id);
    const title = label ?? <D4HItemRef value={item.ref} />;

    if (teamSlug === null) return <>{title}</>;

    const href =
        member && member.owner.id === item.owner.id
            ? route("/teams/[slug]/d4h/members/[member_id]/items/[item_id]", {
                  slug: teamSlug,
                  member_id: String(member.id),
                  item_id: String(item.id),
              })
            : route("/teams/[slug]/d4h/items/[item_id]", {
                  slug: teamSlug,
                  item_id: String(item.id),
              });

    return <EntityLink href={href} title={title} type="D4H Equipment Item" />;
}
