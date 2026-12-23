/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h/tasks
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { D4HModule_D4HTasks_List } from "@/modules/d4h/components/tasks/d4h-tasks-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h/tasks">;

export const instant = true;

export const metadata: Metadata = { title: `D4H Tasks ${TITLE_SEPARATOR} D4H` };

export default function D4HModule_D4HTasks_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="D4H Tasks" />}>
                <TasksLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function TasksLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.d4hTasks.listOpenTasks.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HModule_D4HTasks_List />
        </HydrateClient>
    );
}
