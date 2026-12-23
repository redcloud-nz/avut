/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audits/drafts/[instance_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_DraftAudit_Content } from "@/modules/d4h-i3/components/audits/draft-audit-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audits/drafts/[instance_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, instance_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const formInstanceId = FormInstanceId.parse(instance_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const draft = await fetchQuery(
        trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
    );

    return { title: `${draft.memberName} ${TITLE_SEPARATOR} Audits` };
}

// The procedures check `i3Audit: create`, so this page doesn't.
export default function D4HI3Module_DraftAudit_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={1} secondaryCards={0} />}>
                <DraftAuditLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function DraftAuditLoader({ params }: Pick<Props, "params">) {
    const { slug, instance_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const formInstanceId = FormInstanceId.parse(instance_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    // Awaited, so a draft that isn't the caller's is a 404.
    await fetchQuery(
        trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />
        </HydrateClient>
    );
}
