/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/issued-types/[type_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TRPCError } from "@trpc/server";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_IssuedType_Content } from "@/modules/d4h-i3/components/issued-types/issued-type-content";
import { getOrganizationSettings } from "@/server/cache/organization-settings";
import { getTeamBySlug } from "@/server/cache/team";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/issued-types/[type_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

function parseId(value: string) {
    const id = Number(value);
    if (!Number.isInteger(id)) notFound();
    return id;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, type_id } = await props.params;
    // Not `requireTeam`: metadata must not redirect, and the team layout is the entry gate.
    const { organization, d4h } = await getTeamBySlug(slug);
    if (!d4h) return {};

    // D4H I3 off for the org: the client gate shows that, so don't fetch (and throw) here.
    const settings = await getOrganizationSettings(organization.id);
    // Flag evaluation uses `Math.random()`, which prerendering rejects until the render is dynamic.
    await connection();
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) {
        return { title: `Issued Type ${TITLE_SEPARATOR} D4H I3` };
    }

    const typeId = parseId(type_id);

    try {
        const kinds = await fetchQuery(
            trpc.d4hApi.listEquipmentKinds.queryOptions({ organizationId: organization.id }),
        );
        const kind = kinds.find((k) => k.id === typeId);
        // The team layout's title template adds the team's name.
        return { title: `${kind?.title ?? "Issued Type"} ${TITLE_SEPARATOR} D4H I3` };
    } catch (error) {
        // No D4H token: keep a usable title, and let the page's error boundary explain.
        if (error instanceof TRPCError && error.code === "PRECONDITION_FAILED") {
            return { title: `Issued Type ${TITLE_SEPARATOR} D4H I3` };
        }
        throw error;
    }
}

/** The items of one equipment type issued to the members of the team's linked D4H team. */
export default function Team_D4HI3_IssuedType_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton breadcrumbs={1} />}>
                <IssuedTypeLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function IssuedTypeLoader({ params }: Pick<Props, "params">) {
    const { slug, type_id } = await params;
    // Cached per request, and already run by the team layout. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const teamId = team.d4h.d4hTeamId;
    const typeId = parseId(type_id);

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listEquipmentKinds.queryOptions({ organizationId: organization.id }));
    prefetch(
        trpc.d4hApi.listTeamIssuedEquipment.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );
    prefetch(
        trpc.d4hTasks.listReturnedItemIds.queryOptions({ organizationId: organization.id, teamId }),
    );
    // Not i3.listTemplates: plain members can view this page but not templates, so the content
    // reads it with a permission-gated, non-suspense query instead.

    return (
        <HydrateClient>
            <D4HI3Module_IssuedType_Content teamId={teamId} typeId={typeId} />
        </HydrateClient>
    );
}
