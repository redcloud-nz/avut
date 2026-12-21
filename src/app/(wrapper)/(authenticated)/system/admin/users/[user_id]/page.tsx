/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/users/[user_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { UserId } from "@/lib/schemas/user";
import { SystemAdmin_User_Content } from "@/modules/system-admin/components/users/user-content";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/system/admin/users/[user_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    await requireSystemAdmin();

    const { user_id } = await props.params;
    const userId = UserId.parse(user_id) ?? notFound();

    const user = await fetchQuery(trpc.users.getUser.queryOptions({ userId }));

    return {
        title: `${user.name} ${TITLE_SEPARATOR} Users`,
    };
}

export default function SystemAdmin_User_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={2} />}>
                <SystemAdmin_User_Loader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_User_Loader({ params }: Pick<Props, "params">) {
    await requireSystemAdmin();

    const { user_id } = await params;
    const userId = UserId.parse(user_id) ?? notFound();

    await fetchQuery(trpc.users.getUser.queryOptions({ userId }));

    return (
        <HydrateClient>
            <SystemAdmin_User_Content userId={userId} />
        </HydrateClient>
    );
}
