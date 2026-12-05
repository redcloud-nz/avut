/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/personnel/[person_id]
 */

import { Metadata } from "next";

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

type Props = PageProps<`/orgs/[slug]/admin/personnel/[person_id]`>;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, person_id } = await props.params;
    const organization = await getOrganizationBySlug(slug);

    const personId = PersonId.schema.parse(person_id);
    const person = await fetchQuery(
        trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
    );

    return {
        title: `${person.name} ${TITLE_SEPARATOR} Personnel`,
    };
}

export default async function AdminModule_Person_Page(props: Props) {
    const { slug, person_id } = await props.params;
    // Cached per request, and already loaded by the org layout. Only for the roles here: it
    // guards nothing.
    const { organization, roles } = await requireOrganization(slug);

    const personId = PersonId.schema.parse(person_id);

    prefetch(trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }));
    prefetch(
        trpc.teams.listTeamMemberships.queryOptions({ organizationId: organization.id, personId }),
    );
    // Awaited, unlike the others: the person's menu and action card read it with `useQuery`, which
    // would mismatch on hydration if it were still streaming. Needs `member: ["view"]`.
    if (hasAnyRoleWithPermissions(roles, { member: ["view"] })) {
        await fetchQuery(
            trpc.personnel.getLinkedUser.queryOptions({
                organizationId: organization.id,
                personId,
            }),
        );
    }

    return (
        <HydrateClient>
            <DrilldownTransition>
                <Std.ScrollContainer>
                    <AdminModule_Person_Content
                        personId={personId}
                        actionCards={<SkillTrack_Person_ActionsCard personId={personId} />}
                    />
                </Std.ScrollContainer>
            </DrilldownTransition>
        </HydrateClient>
    );
}
