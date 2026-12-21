/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TRPCError } from "@trpc/server";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_ItemReturn_Card } from "@/modules/d4h-i3/components/equipment-item/item-return-action";
import { D4HI3Module_ItemReturnedBadge } from "@/modules/d4h-i3/components/equipment-item/item-returned-badge";
import { D4HModule_EquipmentItem_Content } from "@/modules/d4h/components/items/equipment-item-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

/**
 * A D4H equipment item's page in team scope, shared by the team-level route and the member-scoped
 * one. Only the breadcrumbs differ, so the member-scoped route passes `member_id` through. The D4H
 * team is the AVUT team's linked one; the client layout gates the module and an unlinked team.
 */
type ItemPageParams = {
    slug: string;
    item_id: string;
    member_id?: string;
};

function parseId(value: string) {
    const id = Number(value);
    if (!Number.isInteger(id)) notFound();
    return id;
}

export async function equipmentItemMetadata({ slug, item_id }: ItemPageParams): Promise<Metadata> {
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h } = await getTeamBySlug(slug);
    if (!d4h) return {};

    // D4H off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h"))) {
        return { title: `Item #${item_id} ${TITLE_SEPARATOR} D4H` };
    }

    const itemId = parseId(item_id);

    try {
        const { item } = await fetchQuery(
            trpc.d4hApi.getEquipmentItem.queryOptions({
                organizationId: organization.id,
                teamId: d4h.d4hTeamId,
                itemId,
            }),
        );
        return { title: `Item ${item.ref} ${TITLE_SEPARATOR} D4H` };
    } catch (error) {
        // No D4H token: keep a usable title, and let the page's error boundary explain.
        if (error instanceof TRPCError && error.code === "PRECONDITION_FAILED") {
            return { title: `Item #${item_id} ${TITLE_SEPARATOR} D4H` };
        }
        throw error;
    }
}

/**
 * The item page's frame. A team item has no trail; a member's item shows Members and the member,
 * so the route passes the number of crumbs for the skeleton.
 */
export function D4HEquipmentItemPage({
    params,
    breadcrumbs,
}: {
    params: Promise<ItemPageParams>;
    breadcrumbs: number;
}) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        breadcrumbs={breadcrumbs}
                        mainCards={1}
                        secondaryCards={1}
                    />
                }
            >
                <EquipmentItemLoader params={params} />
            </Suspense>
        </Std.Page>
    );
}

/**
 * When D4H I3 is usable, I3's action card (Return, with its dialog) and returned badge are passed
 * in as slots: the D4H module can't import I3, but the page can.
 */
async function EquipmentItemLoader({ params }: { params: Promise<ItemPageParams> }) {
    const { slug, item_id, member_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;
    const withI3 = await isTeamModuleUsable(settings, "d4h-i3");

    const teamId = team.d4h.d4hTeamId;
    const itemId = parseId(item_id);
    const memberId = member_id === undefined ? undefined : parseId(member_id);

    prefetch(
        trpc.d4hApi.getEquipmentItem.queryOptions({
            organizationId: organization.id,
            teamId,
            itemId,
        }),
    );
    prefetch(
        trpc.d4hApi.listEquipmentItemContents.queryOptions({
            organizationId: organization.id,
            teamId,
            itemId,
        }),
    );
    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listEquipmentCategories.queryOptions({ organizationId: organization.id }));
    if (memberId !== undefined) {
        // For the member's name in the breadcrumbs.
        prefetch(
            trpc.d4hApi.listTeamMembers.queryOptions({ organizationId: organization.id, teamId }),
        );
    }
    // The tasks card renders only for `d4hTask: ["view"]`; for anyone else this prefetch fails
    // quietly and the card never asks for it.
    prefetch(
        trpc.d4hTasks.listItemTasks.queryOptions({
            organizationId: organization.id,
            teamId,
            itemId,
        }),
    );
    if (withI3) {
        prefetch(
            trpc.d4hTasks.listReturnedItemIds.queryOptions({
                organizationId: organization.id,
                teamId,
            }),
        );
    }

    return (
        <HydrateClient>
            <D4HModule_EquipmentItem_Content
                teamId={teamId}
                itemId={itemId}
                memberId={memberId}
                actionCard={
                    withI3 ? <D4HI3Module_ItemReturn_Card teamId={teamId} itemId={itemId} /> : null
                }
                statusBadge={
                    withI3 ? (
                        <D4HI3Module_ItemReturnedBadge teamId={teamId} itemId={itemId} />
                    ) : null
                }
            />
        </HydrateClient>
    );
}
