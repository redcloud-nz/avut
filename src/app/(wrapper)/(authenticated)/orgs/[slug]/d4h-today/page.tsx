/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-today
 */

import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { D4HToday_Content } from "@/components/d4h-today/d4h-today-content";
import { UserId } from "@/lib/schemas/user";
import { getPersonalD4HAccessTokenForUser } from "@/server/d4h-access-token";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-today">;

export const instant = true;

export const metadata = {
    title: `Today`,
};

export default function D4HToday_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Have I responded to today’s training?"
                        breadcrumbs={0}
                        mainCards={1}
                        secondaryCards={0}
                        className="max-w-3xl"
                    />
                }
            >
                <TodayLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function TodayLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    const { organization, settings, session } = await requireOrganization(slug);

    let availability: "d4h-disabled" | "no-personal-token" | "ready";
    if (settings.integrations.d4h.enabled === false) {
        availability = "d4h-disabled";
    } else {
        const userId = UserId.schema.parse(session.user.id);
        const token = await getPersonalD4HAccessTokenForUser(organization.id, userId);
        availability = token ? "ready" : "no-personal-token";
    }

    if (availability === "ready") {
        prefetch(trpc.d4hApi.myActivitiesToday.queryOptions({ organizationId: organization.id }));
    }

    return (
        <HydrateClient>
            <D4HToday_Content availability={availability} />
        </HydrateClient>
    );
}
