/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { notFound } from "next/navigation";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { CardContent } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { useOrganization } from "@/hooks/use-organization";
import { D4HModule_OpenRecordInD4H_Button } from "@/modules/d4h/components/open-in-d4h-button";
import { trpc } from "@/trpc/client";

/**
 * A team's linked D4H team: its details and Open in D4H. A page at the team-scope D4H module's top
 * level, so no trail.
 */
export function D4HModule_Team_Content({ teamId }: { teamId: number }) {
    const organization = useOrganization();

    const { data: teams } = useSuspenseQuery(
        trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }),
    );

    const team = teams.find((t) => t.id === teamId);
    if (!team) notFound();

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>{team.title}</Saratoga.Title>
                <Saratoga.Actions>
                    <D4HModule_OpenRecordInD4H_Button record="team" id={teamId} teamId={teamId} />
                </Saratoga.Actions>
            </Saratoga.Header>
            <RecordCard label="D4H Team">
                <CardContent>
                    <DataList>
                        <RecordCardId label="D4H ID" id={String(team.id)} />
                        <DataItem>
                            <DataItemTitle>Name</DataItemTitle>
                            <DataItemValue>{team.title}</DataItemValue>
                        </DataItem>
                    </DataList>
                </CardContent>
            </RecordCard>
        </Saratoga.Root>
    );
}
