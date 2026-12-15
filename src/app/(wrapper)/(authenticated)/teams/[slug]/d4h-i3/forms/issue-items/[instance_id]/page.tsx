/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/forms/issue-items/[instance_id]
 */

import { Metadata } from "next";
import { notFound } from "next/navigation";

import { Std } from "@/components/blocks/std";
import { I3IssueItemsFormData } from "@/forms/i3-issue-items/schema";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3IssueItemsForm } from "@/lib/forms";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { D4HI3Module_IssueItems_FormInstance_Content } from "@/modules/d4h-i3/components/issue-items-form-content";
import { D4HI3Module_IssueItems_SubmittedView } from "@/modules/d4h-i3/components/issue-items-submitted-view";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { fetchQuery, HydrateClient, prefetch, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Issue Items ${TITLE_SEPARATOR} D4H I3` };

/** One of the caller's Issue Items forms, for a member of the team's linked D4H team. */
export default async function Team_D4HI3_IssueItems_Form_Page(
    props: PageProps<"/teams/[slug]/d4h-i3/forms/issue-items/[instance_id]">,
) {
    const { slug, instance_id } = await props.params;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const teamId = team.d4h.d4hTeamId;

    const parsedId = FormInstanceId.schema.safeParse(instance_id);
    if (!parsedId.success) notFound();
    const instanceId = parsedId.data;

    // Awaited, so a missing (or another user's) form is a 404 rather than a client-side throw.
    const instanceQuery = trpc.forms.getFormInstance.queryOptions({
        organizationId: organization.id,
        formKey: I3IssueItemsForm.formKey,
        formInstanceId: instanceId,
    });
    const instance = await fetchQuery(instanceQuery);
    const recipient = (instance.formData as Partial<I3IssueItemsFormData>).recipient;
    // Another team's form: it's in org scope, and under its own team.
    if (recipient?.teamId !== teamId) notFound();

    if (instance.formStatus !== "Draft") {
        prefetch(instanceQuery);

        return (
            <HydrateClient>
                <Std.ScrollContainer>
                    <D4HI3Module_IssueItems_SubmittedView instanceId={instanceId} />
                </Std.ScrollContainer>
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
            <Std.ScrollContainer>
                <D4HI3Module_IssueItems_FormInstance_Content
                    instanceId={instanceId}
                    teamId={teamId}
                />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
