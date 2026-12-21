/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h/types/[type_id]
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
import { D4HModule_Type_Content } from "@/modules/d4h/components/catalogue/type-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h/types/[type_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

function parseTypeId(type_id: string) {
    const typeId = Number(type_id);
    if (!Number.isInteger(typeId)) notFound();
    return typeId;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, type_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h } = await getTeamBySlug(slug);
    if (!d4h) return {};

    // D4H off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h"))) return {};

    const typeId = parseTypeId(type_id);

    try {
        const types = await fetchQuery(
            trpc.d4hApi.listEquipmentKinds.queryOptions({
                organizationId: organization.id,
                teamId: d4h.d4hTeamId,
            }),
        );
        const type = types.find((x) => x.id === typeId);
        return { title: `${type?.title ?? "Type"} ${TITLE_SEPARATOR} D4H` };
    } catch (error) {
        // No D4H token: keep a usable title, and let the page's error boundary explain.
        if (error instanceof TRPCError && error.code === "PRECONDITION_FAILED") {
            return { title: `Type ${TITLE_SEPARATOR} D4H` };
        }
        throw error;
    }
}

/** A type of the linked D4H team's equipment, with the items the team owns. */
export default function Team_D4H_Type_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton breadcrumbs={2} mainCards={1} secondaryCards={0} />
                }
            >
                <TypeLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function TypeLoader({ params }: Pick<Props, "params">) {
    const { slug, type_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const teamId = team.d4h.d4hTeamId;
    const typeId = parseTypeId(type_id);

    prefetch(
        trpc.d4hApi.listEquipmentKinds.queryOptions({ organizationId: organization.id, teamId }),
    );
    prefetch(
        trpc.d4hApi.listEquipmentKindItems.queryOptions({
            organizationId: organization.id,
            teamId,
            kindId: typeId,
        }),
    );

    return (
        <HydrateClient>
            <D4HModule_Type_Content typeId={typeId} />
        </HydrateClient>
    );
}
