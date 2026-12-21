/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3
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

type Props = PageProps<"/teams/[slug]/d4h-i3">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "D4H I3" };

/**
 * The team's I3 pages: the Issue and Return forms, its issued types, the bundles and their
 * comparisons, the templates, and the audit campaigns and audits.
 */
export default function Team_D4HI3_Index_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="D4H I3">
                <Suspense fallback={<IndexListSkeleton items={7} />}>
                    <TeamD4HI3Index_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The module's links: they need the slug, and all are gated by the current user's roles. */
async function TeamD4HI3Index_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders.
    const { team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    return (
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
                                See which equipment types are issued to the team&apos;s members, and
                                who holds what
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
                                Standard-issue equipment lists, and which of the team&apos;s members
                                hold or are missing each item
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
                                The equipment templates bundles are made of, and their variants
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
                                Ask members to check the equipment they hold, then fix D4H and see
                                what&apos;s needed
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
    );
}
