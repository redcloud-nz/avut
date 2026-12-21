/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/forms/return-items/[instance_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SaratogaDetail_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { I3ReturnItemsFormData } from "@/forms/i3-return-items/schema";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3ReturnItemsForm } from "@/lib/forms";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_ReturnItems_FormInstance_Content } from "@/modules/d4h-i3/components/return-items-form-content";
import { D4HI3Module_ReturnItems_SubmittedView } from "@/modules/d4h-i3/components/return-items-submitted-view";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/forms/return-items/[instance_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Return Items ${TITLE_SEPARATOR} D4H I3` };

/** One of the caller's Return Items forms, for a member of the team's linked D4H team. */
export default function Team_D4HI3_ReturnItems_Form_Page(props: Props) {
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
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const teamId = team.d4h.d4hTeamId;

    const instanceId = FormInstanceId.parse(instance_id) ?? notFound();

    // Awaited, so a missing (or another user's) form is a 404 rather than a client-side throw,
    // and a draft's "Returned by" decides which item queries to warm.
    const instanceQuery = trpc.forms.getFormInstance.queryOptions({
        organizationId: organization.id,
        formKey: I3ReturnItemsForm.formKey,
        formInstanceId: instanceId,
    });
    const instance = await fetchQuery(instanceQuery);
    const recipient = (instance.formData as Partial<I3ReturnItemsFormData>).recipient;
    // Another team's form: it's in org scope, and under its own team.
    if (recipient?.teamId !== teamId) notFound();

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

    if (recipient.id > 0) {
        prefetch(
            trpc.d4hApi.listMemberEquipment.queryOptions({
                organizationId: organization.id,
                teamId,
                memberId: recipient.id,
            }),
        );
        prefetch(
            trpc.d4hTasks.listReturnedItemIds.queryOptions({
                organizationId: organization.id,
                teamId,
            }),
        );
    }

    return (
        <HydrateClient>
            <D4HI3Module_ReturnItems_FormInstance_Content instanceId={instanceId} teamId={teamId} />
        </HydrateClient>
    );
}
