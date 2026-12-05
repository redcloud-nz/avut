/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/audits/drafts/[instance_id]
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_DraftAudit_Content } from "@/modules/d4h-i3/components/audits/draft-audit-content";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/audits/drafts/[instance_id]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
    const { slug, instance_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return {};
    const organization = await getOrganizationBySlug(slug);

    const formInstanceId = FormInstanceId.schema.parse(instance_id);
    const draft = await fetchQuery(
        trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
    );

    return { title: `${draft.memberName} ${TITLE_SEPARATOR} Audits` };
}

// The procedures check `i3Audit: create`, so this page doesn't.
export default async function D4HI3Module_DraftAudit_Page(props: Props) {
    const { slug, instance_id } = await props.params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    const formInstanceId = FormInstanceId.schema.parse(instance_id);

    // Awaited, so a draft that isn't the caller's is a 404.
    await fetchQuery(
        trpc.i3Audits.getDraft.queryOptions({ organizationId: organization.id, formInstanceId }),
    );

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_DraftAudit_Content formInstanceId={formInstanceId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
