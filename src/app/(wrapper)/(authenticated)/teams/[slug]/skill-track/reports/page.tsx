/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/skill-track/reports
 */

import { ChevronRightIcon } from "lucide-react";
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

type Props = PageProps<"/teams/[slug]/skill-track/reports">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export default function Team_SkillsTrack_Reports_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="Skills Reports">
                <Suspense fallback={<IndexListSkeleton items={4} />}>
                    <SkillTrackReports_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The report links: they need the slug, and they're gated by the current user's roles. */
async function SkillTrackReports_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders.
    const { settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "skill-track"))) return null;

    return (
        <ItemGroup>
            {/* In team scope this one lists the team's roster for its picker, so it
                needs `team: ["view"]` too. The other three are fixed to the team and
                read no team list. */}
            <Protect permissions={{ skillCheck: ["view"], team: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link
                        href={route("/teams/[slug]/skill-track/reports/person", {
                            slug,
                        })}
                    >
                        <ItemContent>
                            <ItemTitle>Personnel Competency</ItemTitle>
                            <ItemDescription>
                                Competency and currency for an individual person.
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
                    <Link href={route("/teams/[slug]/skill-track/reports/team", { slug })}>
                        <ItemContent>
                            <ItemTitle>Team Competency</ItemTitle>
                            <ItemDescription>
                                Competency gaps across the team, summarised per skill.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
                <Item variant="outline" asChild>
                    <Link
                        href={route("/teams/[slug]/skill-track/reports/matrix", {
                            slug,
                        })}
                    >
                        <ItemContent>
                            <ItemTitle>Personnel × Skill Matrix</ItemTitle>
                            <ItemDescription>
                                Every person against every skill in one grid.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
                <Item variant="outline" asChild>
                    <Link href={route("/teams/[slug]/skill-track/reports/skill", { slug })}>
                        <ItemContent>
                            <ItemTitle>Skill Coverage</ItemTitle>
                            <ItemDescription>Who currently holds a given skill.</ItemDescription>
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
