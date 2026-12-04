/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/forms/return-items
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3ReturnItemsForm } from "@/lib/forms";
import { D4HI3Module_ReturnItems_FormInstanceList } from "@/modules/d4h-i3/components/return-items-form-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, prefetchInfinite, trpc } from "@/trpc/server";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Return Items ${TITLE_SEPARATOR} D4H I3` };

/** The caller's Return Items forms for members of the team's linked D4H team. */
export default async function Team_D4HI3_ReturnItems_Page(
    props: PageProps<"/teams/[slug]/d4h-i3/forms/return-items">,
) {
    const { slug } = await props.params;
    const { tab } = await props.searchParams;
    // Cached per request, and already run by the team layout. Read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // Unlinked: the client layout renders the not-linked state in place of this page.
    if (!team.d4h) return null;
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;

    const teamId = team.d4h.d4hTeamId;

    prefetch(
        trpc.forms.listDraftFormInstances.queryOptions({
            organizationId: organization.id,
            formKey: I3ReturnItemsForm.formKey,
        }),
    );
    // Only for the tab that shows it. Same input as the Submitted list's client query (no
    // `limit`), so the keys match.
    if (tab === "submitted") {
        prefetchInfinite(
            trpc.forms.listSubmittedFormInstances.infiniteQueryOptions(
                {
                    organizationId: organization.id,
                    formKey: I3ReturnItemsForm.formKey,
                    recipientTeamId: teamId,
                },
                { getNextPageParam: (page) => page.nextCursor ?? undefined },
            ),
        );
    }

    return (
        <HydrateClient>
            <Std.ScrollContainer>
                <D4HI3Module_ReturnItems_FormInstanceList teamId={teamId} />
            </Std.ScrollContainer>
        </HydrateClient>
    );
}
