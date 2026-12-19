/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/organization-settings
 */

import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { AdminModule_Settings_Content } from "@/modules/org-admin/components/organization-settings/organization-settings-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/admin/organization-settings">;

export const instant = true;

export default function AdminModule_Settings_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Organisation Settings"
                        breadcrumbs={0}
                        secondaryCards={0}
                    />
                }
            >
                <SettingsLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function SettingsLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    const organization = await getOrganizationBySlug(slug);

    prefetch(
        trpc.settings.getOrganizationSettings.queryOptions({ organizationId: organization.id }),
    );

    return (
        <HydrateClient>
            <AdminModule_Settings_Content />
        </HydrateClient>
    );
}
