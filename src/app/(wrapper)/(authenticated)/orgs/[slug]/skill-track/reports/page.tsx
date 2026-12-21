/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/skill-track/reports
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
import { isOrganizationModuleUsable } from "@/server/module-flags";

type Props = PageProps<"/orgs/[slug]/skill-track/reports">;

export const instant = true;

export default function SkillsTrack_Reports_Page(props: Props) {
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
    if (!(await isOrganizationModuleUsable(slug, "skill-track"))) return null;

    return (
        <ItemGroup>
            <Protect permissions={{ skillCheck: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link
                        href={route("/orgs/[slug]/skill-track/reports/person", {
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
            {/* These three also list teams for their scope picker/filter, so they
                need `team: ["view"]` too — `skillCheck: ["view"]` alone would show
                a link that then hits a FORBIDDEN error when it loads. */}
            <Protect permissions={{ skillCheck: ["view"], team: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/orgs/[slug]/skill-track/reports/team", { slug })}>
                        <ItemContent>
                            <ItemTitle>Team Competency</ItemTitle>
                            <ItemDescription>
                                Competency gaps across a team or the whole organisation, summarised
                                per skill.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
                <Item variant="outline" asChild>
                    <Link
                        href={route("/orgs/[slug]/skill-track/reports/matrix", {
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
                    <Link href={route("/orgs/[slug]/skill-track/reports/skill", { slug })}>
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
