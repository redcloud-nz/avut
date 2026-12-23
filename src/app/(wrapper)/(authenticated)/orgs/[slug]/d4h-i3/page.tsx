/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3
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

type Props = PageProps<"/orgs/[slug]/d4h-i3">;

export const instant = true;

export default function D4HI3_Index_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="D4H I3">
                <Suspense fallback={<IndexListSkeleton items={6} />}>
                    <D4HI3Index_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The module's links: they need the slug, and all are gated by the current user's roles. */
async function D4HI3Index_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;

    return (
        <ItemGroup>
            <Protect permissions={{ i3Item: ["issue"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/orgs/[slug]/d4h-i3/forms/issue-items", { slug })}>
                        <ItemContent>
                            <ItemTitle>Issue Items</ItemTitle>
                            <ItemDescription>Record items being issued to members</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ i3Item: ["return"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/orgs/[slug]/d4h-i3/forms/return-items", { slug })}>
                        <ItemContent>
                            <ItemTitle>Return Items</ItemTitle>
                            <ItemDescription>
                                Record items being returned by members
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
                    <Link href={route("/orgs/[slug]/d4h-i3/bundles", { slug })}>
                        <ItemContent>
                            <ItemTitle>Bundles</ItemTitle>
                            <ItemDescription>
                                Standard-issue equipment lists, and who holds or is missing each
                                item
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
                    <Link href={route("/orgs/[slug]/d4h-i3/templates", { slug })}>
                        <ItemContent>
                            <ItemTitle>Templates</ItemTitle>
                            <ItemDescription>View and manage D4H I3 templates</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
            </Protect>
            <Protect permissions={{ i3Audit: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/orgs/[slug]/d4h-i3/audit-campaigns", { slug })}>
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
                    <Link href={route("/orgs/[slug]/d4h-i3/audits", { slug })}>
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
