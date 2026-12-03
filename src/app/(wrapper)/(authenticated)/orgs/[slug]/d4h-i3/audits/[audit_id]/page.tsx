/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audits/[audit_id]
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3AuditId } from "@/lib/schemas/i3-audit";
import { D4HI3Module_Audit_Content } from "@/modules/d4h-i3/components/audits/audit-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audits/[audit_id]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, audit_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const organization = await getOrganizationBySlug(slug);

    const auditId = I3AuditId.schema.parse(audit_id);
    const audit = await fetchQuery(
        trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }),
    );

    return { title: `${audit.memberName} ${TITLE_SEPARATOR} Audits` };
}

// Unlinked and for system admins only: `i3Audits` refuses anyone else.
export default async function D4HI3Module_Audit_Page(props: Props) {
    const { slug, audit_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    const auditId = I3AuditId.schema.parse(audit_id);

    // `listAuditDifferences` isn't prefetched: it reads D4H live with the caller's token, and when
    // there's none its PRECONDITION_FAILED has to reach the client, which shows the no-token alert.
    prefetch(trpc.i3Audits.getAudit.queryOptions({ organizationId: organization.id, auditId }));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_Audit_Content auditId={auditId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
