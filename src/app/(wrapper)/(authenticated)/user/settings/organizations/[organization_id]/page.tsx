/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/settings/organizations/[organization_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { OrganizationId } from "@/lib/schemas/organization";
import { UserSettings_OrganizationContent } from "@/modules/user-settings/components/organization-content";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/user/settings/organizations/[organization_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { organization_id } = await props.params;
    const organizationId = OrganizationId.parse(organization_id) ?? notFound();

    const memberships = await fetchQuery(trpc.user.listMemberships.queryOptions());
    const membership = memberships.find((m) => m.organization.id === organizationId);

    return { title: membership?.organization.name ?? "Organisation" };
}

export default function UserSettings_Organization_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={0} />}>
                <UserSettings_Organization_Loader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/** Loads the user's memberships and finds this organisation's among them. */
async function UserSettings_Organization_Loader({ params }: Pick<Props, "params">) {
    const { organization_id } = await params;
    const organizationId = OrganizationId.parse(organization_id) ?? notFound();

    const memberships = await fetchQuery(trpc.user.listMemberships.queryOptions());
    if (!memberships.some((m) => m.organization.id === organizationId)) notFound();

    return (
        <HydrateClient>
            <UserSettings_OrganizationContent organizationId={organizationId} />
        </HydrateClient>
    );
}
