/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h/teams
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { D4HModule_Teams_List } from "@/modules/d4h/components/teams/d4h-teams-list";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h/teams">;

export const instant = true;

export const metadata: Metadata = { title: `Teams ${TITLE_SEPARATOR} D4H` };

export default function D4HModule_Teams_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Teams" />}>
                <TeamsLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function TeamsLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h"))) return null;
    const { organization, roles } = await requireOrganization(slug);

    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.user.listTeamGrants.queryOptions());
    // A gated fetch the pattern doc allows: the AVUT Team column is part of the one list, shown
    // only behind `team: ["view"]` (which `listTeams` requires), and the list reads it with plain
    // `useQuery`, so it can't sit in a `ClientSuspense` of its own.
    if (hasAnyRoleWithPermissions(roles, { team: ["view"] })) {
        prefetch(trpc.teams.listTeams.queryOptions({ organizationId: organization.id }));
    }

    return (
        <HydrateClient>
            <D4HModule_Teams_List />
        </HydrateClient>
    );
}
