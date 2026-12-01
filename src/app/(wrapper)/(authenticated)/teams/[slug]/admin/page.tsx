/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin
 */

import { ChevronRightIcon } from "lucide-react";
import { Metadata } from "next";
import Link from "next/link";

import { Std } from "@/components/blocks/std";
import { Protect } from "@/components/protect";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { route } from "@/lib/routes";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Team Admin" };

/** Team Admin's index: a tile per page, each gated like its sidebar item. */
export default async function TeamAdmin_Index_Page(props: PageProps<"/teams/[slug]/admin">) {
    const { slug } = await props.params;

    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="Team Admin">
                <ItemGroup>
                    <Protect permissions={{ team: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/admin/team", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Team</ItemTitle>
                                    <ItemDescription>
                                        The team&apos;s details and its D4H link.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/admin/members", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Members</ItemTitle>
                                    <ItemDescription>The personnel on this team.</ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ member: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/admin/users", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Users</ItemTitle>
                                    <ItemDescription>
                                        The users who have access to this team.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ member: ["update"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/admin/invitations", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Invitations</ItemTitle>
                                    <ItemDescription>
                                        Invite someone new to this team.
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                </ItemGroup>
            </Std.IndexPage>
        </Std.ScrollContainer>
    );
}
