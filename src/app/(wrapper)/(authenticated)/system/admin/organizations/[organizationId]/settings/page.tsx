/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system/admin/organizations/[organizationId]/settings
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { OrganizationId } from "@/lib/schemas/organization";
import { SystemAdmin_OrganizationSettings_Content } from "@/modules/system-admin/components/organizations/organization-settings-content";
import { resolveModuleFlags } from "@/server/module-flags";
import { requireSystemAdmin } from "@/server/system-admin-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/system/admin/organizations/[organizationId]/settings">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    await requireSystemAdmin();

    const { organizationId: raw } = await props.params;
    const organizationId = OrganizationId.parse(raw) ?? notFound();

    const organization = await fetchQuery(
        trpc.organizations.getOrganizationAsAdmin.queryOptions({ organizationId }),
    );

    return {
        title: `Settings ${TITLE_SEPARATOR} ${organization.name}`,
    };
}

export default function SystemAdmin_OrganizationSettings_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Settings"
                        breadcrumbs={2}
                        mainCards={1}
                        secondaryCards={1}
                    />
                }
            >
                <SystemAdmin_OrganizationSettings_Loader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

/** The system-admin check is the page's gate, so it comes first. */
async function SystemAdmin_OrganizationSettings_Loader({ params }: Pick<Props, "params">) {
    await requireSystemAdmin();

    const { organizationId: raw } = await params;
    const organizationId = OrganizationId.parse(raw) ?? notFound();

    await fetchQuery(trpc.organizations.getOrganizationAsAdmin.queryOptions({ organizationId }));
    prefetch(trpc.settings.getOrganizationSettings.queryOptions({ organizationId }));

    const moduleFlags = await resolveModuleFlags();

    return (
        <HydrateClient>
            <SystemAdmin_OrganizationSettings_Content
                organizationId={organizationId}
                moduleFlags={moduleFlags}
            />
        </HydrateClient>
    );
}
