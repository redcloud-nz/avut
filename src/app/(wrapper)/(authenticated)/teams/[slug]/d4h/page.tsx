/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h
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
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "D4H" };

/** The team's D4H index: links to the sections for its linked D4H team. */
export default async function Team_D4H_Page(props: PageProps<"/teams/[slug]/d4h">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout.
    const { team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h"))) return null;

    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="D4H">
                <ItemGroup>
                    <Item variant="outline" asChild>
                        <Link href={route("/teams/[slug]/d4h/team", { slug })}>
                            <ItemContent>
                                <ItemTitle>Team</ItemTitle>
                                <ItemDescription>
                                    The D4H team this team is linked to.
                                </ItemDescription>
                            </ItemContent>
                            <ItemActions>
                                <ChevronRightIcon className="size-4" />
                            </ItemActions>
                        </Link>
                    </Item>
                    <Protect permissions={{ d4hEquipment: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h/members", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Members</ItemTitle>
                                    <ItemDescription>
                                        The team&apos;s members in D4H and the equipment issued to
                                        each.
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
                                        Categories, their types and each type&apos;s items in this
                                        team.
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
                                    <ItemDescription>
                                        Equipment brands and their models.
                                    </ItemDescription>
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
                                        This team&apos;s equipment changes waiting to be made in
                                        D4H.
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
