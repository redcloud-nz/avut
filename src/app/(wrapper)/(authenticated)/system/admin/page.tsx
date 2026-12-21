/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin
 */

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { IndexListSkeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { requireSystemAdmin } from "@/server/system-admin-access";

export const instant = true;

export default function SystemAdmin_Index_Page() {
    return (
        <Std.Page>
            <Std.IndexPage title="System Administration">
                <Suspense fallback={<IndexListSkeleton items={3} />}>
                    <SystemAdmin_Index_Links />
                </Suspense>
            </Std.IndexPage>
        </Std.Page>
    );
}

/**
 * The module's links. They're static, but they wait for the system-admin check (the page's gate
 * now that `system/admin` has no blocking layout), so a non-admin never sees them.
 */
async function SystemAdmin_Index_Links() {
    await requireSystemAdmin();

    return (
        <ItemGroup>
            <Item variant="outline" asChild>
                <Link href="/system/admin/organizations">
                    <ItemContent>
                        <ItemTitle>Organisations</ItemTitle>
                        <ItemDescription>
                            Provision organisations, manage membership, and edit settings site-wide.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <ChevronRightIcon className="size-4" />
                    </ItemActions>
                </Link>
            </Item>
            <Item variant="outline" asChild>
                <Link href="/system/admin/groups">
                    <ItemContent>
                        <ItemTitle>Groups</ItemTitle>
                        <ItemDescription>Bind organisations together as groups.</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <ChevronRightIcon className="size-4" />
                    </ItemActions>
                </Link>
            </Item>
            <Item variant="outline" asChild>
                <Link href="/system/admin/users">
                    <ItemContent>
                        <ItemTitle>Users</ItemTitle>
                        <ItemDescription>
                            Inspect user accounts and their organisation memberships.
                        </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                        <ChevronRightIcon className="size-4" />
                    </ItemActions>
                </Link>
            </Item>
        </ItemGroup>
    );
}
