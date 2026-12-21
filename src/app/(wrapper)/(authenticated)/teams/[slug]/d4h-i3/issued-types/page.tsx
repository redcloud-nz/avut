/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/issued-types
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HI3Module_TeamIssuedTypes } from "@/modules/d4h-i3/components/issued-types/team-issued-types";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/issued-types">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Issued Types ${TITLE_SEPARATOR} D4H I3` };

/** The equipment types issued to the members of the team's linked D4H team. */
export default function Team_D4HI3_IssuedTypes_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Issued Types" />}>
                <IssuedTypesLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function IssuedTypesLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const teamId = team.d4h.d4hTeamId;

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listEquipmentCategories.queryOptions({ organizationId: organization.id }));
    prefetch(
        trpc.d4hApi.listTeamIssuedEquipment.queryOptions({
            organizationId: organization.id,
            teamId,
        }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_TeamIssuedTypes teamId={teamId} />
        </HydrateClient>
    );
}
