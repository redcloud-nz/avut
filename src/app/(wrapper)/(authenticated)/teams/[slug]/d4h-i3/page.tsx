/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3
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
export const metadata: Metadata = { title: "D4H I3" };

/**
 * The team's I3 pages: the Issue and Return forms, its issued types, the bundles and their
 * comparisons, the templates, and the audit campaigns and audits.
 */
export default async function Team_D4HI3_Index_Page(props: PageProps<"/teams/[slug]/d4h-i3">) {
    const { slug } = await props.params;
    // Cached per request, and already run by the team layout.
    const { team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="D4H I3">
                <ItemGroup>
                    <Protect permissions={{ i3Item: ["issue"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/forms/issue-items", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Issue Items</ItemTitle>
                                    <ItemDescription>
                                        Record items being issued to the team&apos;s members
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ i3Item: ["return"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/forms/return-items", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Return Items</ItemTitle>
                                    <ItemDescription>
                                        Record items being returned by the team&apos;s members
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ i3Item: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/issued-types", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Issued Types</ItemTitle>
                                    <ItemDescription>
                                        See which equipment types are issued to the team&apos;s
                                        members, and who holds what
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ i3Bundle: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/bundles", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Bundles</ItemTitle>
                                    <ItemDescription>
                                        Standard-issue equipment lists, and which of the team&apos;s
                                        members hold or are missing each item
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ i3Template: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/templates", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Templates</ItemTitle>
                                    <ItemDescription>
                                        The equipment templates bundles are made of, and their
                                        variants
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ i3Audit: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/audit-campaigns", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Audit Campaigns</ItemTitle>
                                    <ItemDescription>
                                        Ask members to check the equipment they hold, then fix D4H
                                        and see what&apos;s needed
                                    </ItemDescription>
                                </ItemContent>
                                <ItemActions>
                                    <ChevronRightIcon className="size-4" />
                                </ItemActions>
                            </Link>
                        </Item>
                    </Protect>
                    <Protect permissions={{ i3Audit: ["view"] }}>
                        <Item variant="outline" asChild>
                            <Link href={route("/teams/[slug]/d4h-i3/audits", { slug })}>
                                <ItemContent>
                                    <ItemTitle>Audits</ItemTitle>
                                    <ItemDescription>
                                        Every submitted audit, and its differences from D4H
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
