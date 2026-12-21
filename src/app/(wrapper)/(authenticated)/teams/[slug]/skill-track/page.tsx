/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track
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
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";

type Props = PageProps<"/teams/[slug]/skill-track">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Skill Track" };

export default function Team_SkillTrack_Index_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="Skill Track">
                <Suspense fallback={<IndexListSkeleton items={5} />}>
                    <SkillTrackIndex_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The module's links: they need the slug, and they're gated by the current user's roles. */
async function SkillTrackIndex_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders.
    const { settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;

    return (
        <ItemGroup>
            <Protect permissions={{ skillPackageSubscription: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/skill-track/packages", { slug })}>
                        <ItemContent>
                            <ItemTitle>Packages</ItemTitle>
                            <ItemDescription>
                                Browse and subscribe to skill packages.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ skillPackageSubscription: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/skill-track/skills", { slug })}>
                        <ItemContent>
                            <ItemTitle>Skills</ItemTitle>
                            <ItemDescription>
                                Every skill in the packages you subscribe to.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ skillCheck: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/skill-track/checks", { slug })}>
                        <ItemContent>
                            <ItemTitle>Checks</ItemTitle>
                            <ItemDescription>
                                Search skill checks and their results.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ skillCheckSession: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/skill-track/sessions", { slug })}>
                        <ItemContent>
                            <ItemTitle>Sessions</ItemTitle>
                            <ItemDescription>View and manage skill check sessions.</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ skillCheck: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/skill-track/reports", { slug })}>
                        <ItemContent>
                            <ItemTitle>Reports</ItemTitle>
                            <ItemDescription>
                                Generate reports on skill check performance.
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
