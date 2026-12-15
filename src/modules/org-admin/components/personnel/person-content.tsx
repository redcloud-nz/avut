/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import type { Route } from "next";
import { Suspense, type ReactNode } from "react";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { SharedName } from "@/components/drilldown-transition";
import { Protect } from "@/components/protect";
import { CardContent, CardLoadingFallback } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { RecordStatusBadge } from "@/components/ui/status-badge";
import { useBackHotkey } from "@/hooks/use-back-hotkey";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { PersonId } from "@/lib/schemas/person";
import { AdminModule_Person_LinkedUser_Card } from "@/modules/org-admin/components/personnel/linked-user-card";
import { trpc } from "@/trpc/client";

import { AdminModule_Person_ActionsCard, AdminModule_PersonMenu } from "./person-menu";
import { AdminModule_Person_TeamMemberships_Section } from "./team-memberships";
import { AdminModule_UpdatePerson_Dialog } from "./update-person";

export function AdminModule_Person_Content({
    personId,
    actionCards,
}: {
    personId: PersonId;
    /** Other modules' action cards for this person, below the page's own. */
    actionCards?: ReactNode;
}) {
    const organization = useOrganization();

    const { data: person } = useSuspenseQuery(
        trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
    );

    // Back to the tab this person is listed on.
    const listRoute = route("/orgs/[slug]/admin/personnel", { slug: organization.slug });
    const listHref = (
        person.status === "Archived" ? `${listRoute}?tab=archived` : listRoute
    ) as Route;

    useBackHotkey(listHref, "Personnel");

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                drillUp
                items={[
                    {
                        label: "Personnel",
                        href: listHref,
                    },
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title badges={<RecordStatusBadge status={person.status} />}>
                    <SharedName name={`person-name-${person.id}`}>{person.name}</SharedName>
                </Saratoga.Title>
            </Saratoga.Header>

            {/* Every card in the secondary column can be absent: full width then. */}
            <Saratoga.Columns className="has-[>[data-slot=secondary]:empty]:grid-cols-1">
                <Saratoga.Column slot="main">
                    <RecordCard
                        label="Person"
                        updatedAt={person.updatedAt}
                        historyHref={route("/orgs/[slug]/admin/personnel/[person_id]/history", {
                            slug: organization.slug,
                            person_id: person.id,
                        })}
                        action={
                            <>
                                <Protect permissions={{ person: ["update"] }}>
                                    <AdminModule_UpdatePerson_Dialog person={person} primary />
                                </Protect>
                                <AdminModule_PersonMenu person={person} />
                            </>
                        }
                    >
                        <CardContent>
                            <DataList>
                                <RecordCardId label="Person ID" id={person.id} />
                                <DataItem>
                                    <DataItemTitle>Name</DataItemTitle>
                                    <DataItemValue>{person.name}</DataItemValue>
                                </DataItem>
                                <DataItem>
                                    <DataItemTitle>Email</DataItemTitle>
                                    <DataItemValue>{person.email}</DataItemValue>
                                </DataItem>
                            </DataList>
                        </CardContent>
                    </RecordCard>
                    <Protect permissions={{ member: ["view"] }}>
                        <Suspense fallback={<CardLoadingFallback />}>
                            <AdminModule_Person_LinkedUser_Card personId={person.id} />
                        </Suspense>
                    </Protect>
                    <Suspense fallback={<CardLoadingFallback />}>
                        <AdminModule_Person_TeamMemberships_Section person={person} />
                    </Suspense>
                </Saratoga.Column>
                <Saratoga.Column slot="secondary" className="empty:hidden">
                    <AdminModule_Person_ActionsCard person={person} />
                    {actionCards}
                </Saratoga.Column>
            </Saratoga.Columns>
        </Saratoga.Root>
    );
}
