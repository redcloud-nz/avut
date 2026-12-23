/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/forms/issue-items/[instance_id]
 */

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { I3IssueItemsForm } from "@/lib/forms";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_IssueItems_FormInstance_Content } from "@/modules/d4h-i3/components/issue-items-form-content";
import { D4HI3Module_IssueItems_SubmittedView } from "@/modules/d4h-i3/components/issue-items-submitted-view";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/forms/issue-items/[instance_id]">;

export const instant = true;

export default function D4HI3Module_Issue_FormInstance_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton title="Issue Items" mainCards={1} secondaryCards={0} />
                }
            >
                <FormInstanceLoader params={props.params} />
            </Suspense>
        </Std.Page>
    );
}

async function FormInstanceLoader({ params }: Pick<Props, "params">) {
    const { slug, instance_id } = await params;
    if (!(await isOrganizationModuleUsable(slug, "d4h-i3"))) return null;
    const organization = await getOrganizationBySlug(slug);

    const instanceId = FormInstanceId.parse(instance_id) ?? notFound();

    // Awaited, so a missing (or another user's) form is a 404 rather than a client-side throw.
    const instanceQuery = trpc.forms.getFormInstance.queryOptions({
        organizationId: organization.id,
        formKey: I3IssueItemsForm.formKey,
        formInstanceId: instanceId,
    });
    const instance = await fetchQuery(instanceQuery);

    if (instance.formStatus !== "Draft") {
        prefetch(instanceQuery);

        return (
            <HydrateClient>
                <D4HI3Module_IssueItems_SubmittedView instanceId={instanceId} />
            </HydrateClient>
        );
    }

    prefetch(
        trpc.forms.listDraftFormInstances.queryOptions({
            organizationId: organization.id,
            formKey: I3IssueItemsForm.formKey,
        }),
    );
    prefetch(trpc.d4hApi.listTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listMembers.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.i3.listTemplates.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.i3.listTemplateVariants.queryOptions({ organizationId: organization.id }));

    return (
        <HydrateClient>
            <D4HI3Module_IssueItems_FormInstance_Content instanceId={instanceId} />
        </HydrateClient>
    );
}
