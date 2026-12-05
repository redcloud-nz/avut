/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audits
 */

import { Std } from "@/components/blocks/std";
import { D4HI3Module_AuditList } from "@/modules/d4h-i3/components/audits/audit-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

export const metadata = {
    title: "Audits",
};

// The procedures check `i3Audit: view`, so this page doesn't.
export default async function D4HI3Module_AuditList_Page(
    props: PageProps<"/orgs/[slug]/d4h-i3/audits">,
) {
    const { slug } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.i3Audits.listAudits.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.i3Audits.listDrafts.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_AuditList />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
