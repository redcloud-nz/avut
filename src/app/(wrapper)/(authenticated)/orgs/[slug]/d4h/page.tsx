/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h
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

type Props = PageProps<"/orgs/[slug]/d4h">;

export const instant = true;

export default function D4H_Index_Page(props: Props) {
    return (
        <Std.Page>
            <Std.IndexPage title="D4H">
                <Suspense fallback={<IndexListSkeleton items={4} />}>
                    <D4HIndex_Links params={props.params} />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/** The module's links: they need the slug, and most are gated by the current user's roles. */
async function D4HIndex_Links({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h"))) return null;

    return (
        <ItemGroup>
            <Item variant="outline" asChild>
                <Link href={route("/orgs/[slug]/d4h/teams", { slug })}>
                    <ItemContent>
                        <ItemTitle>Teams</ItemTitle>
                        <ItemDescription>The D4H teams your access token can see.</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <ChevronRightIcon className="size-4" />
                    </ItemActions>
                </Link>
            </Item>
            <Protect permissions={{ d4hEquipment: ["view"] }}>
                <Item variant="outline" asChild>
                    <Link href={route("/orgs/[slug]/d4h/categories", { slug })}>
                        <ItemContent>
                            <ItemTitle>Equipment Categories</ItemTitle>
                            <ItemDescription>
                                Categories, their types and each type&apos;s items in every team.
                            </ItemDescription>
                        </ItemContent>
                        <ItemActions>
                            <ChevronRightIcon className="size-4" />
                        </ItemActions>
                    </Link>
                </Item>
                <Item variant="outline" asChild>
                    <Link href={route("/orgs/[slug]/d4h/brands", { slug })}>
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
                    <Link href={route("/orgs/[slug]/d4h/tasks", { slug })}>
                        <ItemContent>
                            <ItemTitle>Tasks</ItemTitle>
                            <ItemDescription>
                                Equipment changes waiting to be made in D4H.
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
