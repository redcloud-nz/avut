/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audits
 */

import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { D4HI3Module_AuditList } from "@/modules/d4h-i3/components/audits/audit-list";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audits">;

export const instant = true;

export const metadata = {
    title: "Audits",
};

// The procedures check `i3Audit: view`, so this page doesn't.
export default function D4HI3Module_AuditList_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Audits" actions={1} />}>
                <AuditListLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function AuditListLoader({ params }: Pick<Props, "params">) {
    const { slug } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    prefetch(trpc.i3Audits.listAudits.queryOptions({ organizationId: organization.id }));
    // Drafts are the list's default tab for those who can start an audit. The prefetch runs for
    // everyone: for a viewer without `i3Audit: create` the procedure refuses it, harmlessly, as
    // their page never reads it.
    prefetch(trpc.i3Audits.listDrafts.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HI3Module_AuditList />
        </HydrateClient>
    );
}
