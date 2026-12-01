/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Saratoga } from "@/components/blocks/saratoga";
import { Protect } from "@/components/protect";
import { CardContent } from "@/components/ui/card";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { useOrganization } from "@/hooks/use-organization";
import { useTeamSlug } from "@/hooks/use-team";
import { route } from "@/lib/routes";
import { D4HModule_OpenRecordInD4H_Button } from "@/modules/d4h/components/open-in-d4h-button";
import { trpc } from "@/trpc/client";

/**
 * A team's D4H overview (the team-scope D4H module root): its linked D4H team's details and links
 * to its sections.
 */
export function D4HModule_Team_Content({ teamId }: { teamId: number }) {
    const organization = useOrganization();
    const teamSlug = useTeamSlug();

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
            <div className="flex flex-col gap-4">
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
                <Protect permissions={{ d4hEquipment: ["view"] }}>
                    <ItemGroup>
                        <Item asChild>
                            <Link href={route("/teams/[slug]/d4h/members", { slug: teamSlug })}>
                                <ItemContent>
                                    <ItemTitle>Members</ItemTitle>
                                    <ItemDescription>
                                        The team&apos;s members in D4H.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                        <Item asChild>
                            <Link href={route("/teams/[slug]/d4h/categories", { slug: teamSlug })}>
                                <ItemContent>
                                    <ItemTitle>Equipment Categories</ItemTitle>
                                    <ItemDescription>
                                        The team&apos;s equipment categories and their types.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                        <Item asChild>
                            <Link href={route("/teams/[slug]/d4h/brands", { slug: teamSlug })}>
                                <ItemContent>
                                    <ItemTitle>Equipment Brands</ItemTitle>
                                    <ItemDescription>
                                        The team&apos;s equipment brands and their models.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </ItemGroup>
                </Protect>
                <Protect permissions={{ d4hTask: ["view"] }}>
                    <ItemGroup>
                        <Item asChild>
                            <Link href={route("/teams/[slug]/d4h/tasks", { slug: teamSlug })}>
                                <ItemContent>
                                    <ItemTitle>Tasks</ItemTitle>
                                    <ItemDescription>
                                        Changes waiting to be made in D4H for the team&apos;s
                                        equipment.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </ItemGroup>
                </Protect>
            </div>
        </Saratoga.Root>
    );
}
