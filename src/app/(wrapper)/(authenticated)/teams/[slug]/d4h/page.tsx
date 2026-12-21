/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h
 */

import { ChevronRightIcon } from "lucide-react";
import { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { IndexListSkeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { Protect } from "@/components/protect";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { route } from "@/lib/routes";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

type Props = PageProps<"/teams/[slug]/d4h">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "D4H" };

/** The team's D4H index: links to the sections for its linked D4H team. */
export default function Team_D4H_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="D4H">
                <Suspense fallback={<IndexListSkeleton items={4} />}>
                    <TeamD4HIndex_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The module's links: they need the slug, and all are gated by the current user's roles. */
async function TeamD4HIndex_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders.
    const { team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    return (
        <ItemGroup>
            <Protect permissions={{ d4hEquipment: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/d4h/members", { slug })}>
                        <ItemContent>
                            <ItemTitle>Members</ItemTitle>
                            <ItemDescription>
                                The team&apos;s members in D4H and the equipment issued to each.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/d4h/categories", { slug })}>
                        <ItemContent>
                            <ItemTitle>Equipment Categories</ItemTitle>
                            <ItemDescription>
                                Categories, their types and each type&apos;s items in this team.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/d4h/brands", { slug })}>
                        <ItemContent>
                            <ItemTitle>Equipment Brands</ItemTitle>
                            <ItemDescription>Equipment brands and their models.</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ d4hTask: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/d4h/tasks", { slug })}>
                        <ItemContent>
                            <ItemTitle>Tasks</ItemTitle>
                            <ItemDescription>
                                This team&apos;s equipment changes waiting to be made in D4H.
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
