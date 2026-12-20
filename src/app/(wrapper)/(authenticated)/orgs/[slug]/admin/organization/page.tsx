/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Paths: /orgs/[slug]/admin/organization
 */

import { Suspense } from "react";

import { Saratoga } from "@/components/blocks/saratoga";
import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { AdminModule_Organization_Content } from "@/modules/org-admin/components/organization/organization-content";
import { getOrganizationBySlug } from "@/server/cache/organization";

type Props = PageProps<"/orgs/[slug]/admin/organization">;

export const instant = true;

export default function AdminModule_Organization_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Organisation"
                        breadcrumbs={0}
                        secondaryCards={0}
                    />
                }
            >
                <OrganizationLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function OrganizationLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    const organization = await getOrganizationBySlug(slug);

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Organisation</Saratoga.Title>
            </Saratoga.Header>
            <AdminModule_Organization_Content
                organization={{
                    id: organization.id,
                    name: organization.name,
                    slug: organization.slug,
                }}
            />
        </Saratoga.Root>
    );
}
