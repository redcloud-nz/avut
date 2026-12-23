/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/d4h-i3/forms/return-items/[instance_id]
 */

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { I3ReturnItemsFormData } from "@/forms/i3-return-items/schema";
import { I3ReturnItemsForm } from "@/lib/forms";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_ReturnItems_FormInstance_Content } from "@/modules/d4h-i3/components/return-items-form-content";
import { D4HI3Module_ReturnItems_SubmittedView } from "@/modules/d4h-i3/components/return-items-submitted-view";
import { getOrganizationBySlug } from "@/server/cache/organization";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/orgs/[slug]/d4h-i3/forms/return-items/[instance_id]">;

export const instant = true;

export default function D4HI3Module_Return_FormInstance_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense
                fallback={
                    <SaratogaDetail_Skeleton
                        title="Return Items"
                        mainCards={1}
                        secondaryCards={0}
                    />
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

    // Awaited, so a missing (or another user's) form is a 404 rather than a client-side throw,
    // and a draft's "Returned by" decides which item queries to warm.
    const instanceQuery = trpc.forms.getFormInstance.queryOptions({
        organizationId: organization.id,
        formKey: I3ReturnItemsForm.formKey,
        formInstanceId: instanceId,
    });
    const instance = await fetchQuery(instanceQuery);

    if (instance.formStatus !== "Draft") {
        prefetch(instanceQuery);
        // No prefetch of `listFormInstanceTasks`: it needs `d4hTask` view, and its readers sit
        // behind `<Protect>`, so they fetch it on demand rather than the page fetching a FORBIDDEN.

        return (
            <HydrateClient>
                <D4HI3Module_ReturnItems_SubmittedView instanceId={instanceId} />
            </HydrateClient>
        );
    }

    prefetch(
        trpc.forms.listDraftFormInstances.queryOptions({
            organizationId: organization.id,
            formKey: I3ReturnItemsForm.formKey,
        }),
    );
    prefetch(trpc.d4hApi.listTeams.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listMembers.queryOptions({ organizationId: organization.id }));
    prefetch(trpc.d4hApi.listAccessibleTeams.queryOptions({ organizationId: organization.id }));

    const recipient = (instance.formData as Partial<I3ReturnItemsFormData>).recipient;
    if (recipient && recipient.id > 0) {
        prefetch(
            trpc.d4hApi.listMemberEquipment.queryOptions({
                organizationId: organization.id,
                teamId: recipient.teamId,
                memberId: recipient.id,
            }),
        );
        prefetch(
            trpc.d4hTasks.listReturnedItemIds.queryOptions({
                organizationId: organization.id,
                teamId: recipient.teamId,
            }),
        );
    }

    return (
        <HydrateClient>
            <D4HI3Module_ReturnItems_FormInstance_Content instanceId={instanceId} />
        </HydrateClient>
    );
}
