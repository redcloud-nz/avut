/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/personnel/[person_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { DrilldownTransition } from "@/components/drilldown-transition";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { hasAnyRoleWithPermissions } from "@/lib/permissions";
import { PersonId } from "@/lib/schemas/person";
import { AdminModule_Person_Content } from "@/modules/org-admin/components/personnel/person-content";
import { SkillTrack_Person_ActionsCard } from "@/modules/skill-track/components/person-actions-card";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { requireOrganization } from "@/server/organization-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/personnel/[person_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, person_id } = await props.params;
    const personId = PersonId.parse(person_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const person = await fetchQuery(
        trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
    );

    return {
        title: `${person.name} ${TITLE_SEPARATOR} Personnel`,
    };
}

export default function AdminModule_Person_Page(props: Props) {
    return (
        <DrilldownTransition>
            <Std.Page>
                <Suspense fallback={<SaratogaDetail_Skeleton />}>
                    <PersonLoader params={props.params} />
                </Suspense>
            </Std.Page>
        </DrilldownTransition>
    );
}

/**
 * The linked user is gated (`member: ["view"]`) but fetched behind the same check, unlike most
 * gated data: the person's menu and action card read it with `useQuery`, which would mismatch
 * on hydration if it were still loading.
 */
async function PersonLoader({ params }: Pick<Props, "params">) {
    const { slug, person_id } = await params;
    const personId = PersonId.parse(person_id) ?? notFound();
    // Cached per request, and already loaded by the org layout. Only for the roles here: it
    // guards nothing.
    const { organization, roles } = await requireOrganization(slug);

    prefetch(
        trpc.teams.listTeamMemberships.queryOptions({ organizationId: organization.id, personId }),
    );
    await Promise.all([
        fetchQuery(
            trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
        ),
        hasAnyRoleWithPermissions(roles, { member: ["view"] })
            ? fetchQuery(
                  trpc.personnel.getLinkedUser.queryOptions({
                      organizationId: organization.id,
                      personId,
                  }),
              )
            : null,
    ]);

    return (
        <HydrateClient>
            <AdminModule_Person_Content
                personId={personId}
                actionCards={<SkillTrack_Person_ActionsCard personId={personId} />}
            />
        </HydrateClient>
    );
}
