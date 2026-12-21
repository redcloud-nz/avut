/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/admin
 */

import { ChevronRightIcon } from "lucide-react";
import { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { IndexListSkeleton } from "@/components/blocks/saratoga-skeleton";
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
import { requireTeam } from "@/server/team-access";

type Props = PageProps<"/teams/[slug]/admin">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Team Admin" };

/** Team Admin's index: a tile per page, each gated like its sidebar item. */
export default function TeamAdmin_Index_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="Team Admin">
                <Suspense fallback={<IndexListSkeleton items={3} />}>
                    <TeamAdmin_Index_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The links: they need the slug, and each is gated by the current user's roles. */
async function TeamAdmin_Index_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders.
    await requireTeam(slug);

    return (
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
                                The users who have access to this team, and invitations to it.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
        </ItemGroup>
    );
}
