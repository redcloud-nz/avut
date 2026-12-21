/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audits/[audit_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_Audit_Content } from "@/modules/d4h-i3/components/audits/audit-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audits/[audit_id]">;

export const instant = true;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, audit_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const auditId = I3AuditId.parse(audit_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    const audit = await fetchQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );

    return { title: `${audit.memberName} ${TITLE_SEPARATOR} Audits` };
}

// The procedures check `i3Audit: view`, so this page doesn't.
export default function D4HI3Module_Audit_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaDetail_Skeleton mainCards={2} secondaryCards={0} />}>
                <AuditLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditLoader({ params }: Pick<Props, "params">) {
    const { slug, audit_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const auditId = I3AuditId.parse(audit_id) ?? notFound();
    const organization = await getOrganizationBySlug(slug);

    // `listAuditDifferences` isn't prefetched: it reads D4H live with the caller's token, and when
    // there's none its PRECONDITION_FAILED has to reach the client, which shows the no-token alert.
    await fetchQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );

    return (
        <HydrateClient>
            <D4HI3Module_Audit_Content auditId={auditId} />
        </HydrateClient>
    );
}
