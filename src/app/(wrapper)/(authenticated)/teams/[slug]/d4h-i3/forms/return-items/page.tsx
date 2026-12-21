/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/forms/return-items
 */

import { Metadata } from "next";
import { Suspense } from "react";

import { SaratogaList_Skeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";
import { TeamD4H_NotLinked } from "@/components/team/team-d4h-not-linked";
import { TITLE_SEPARATOR } from "@/lib/constants";
import { I3ReturnItemsForm } from "@/lib/forms";
import { D4HI3Module_ReturnItems_FormInstanceList } from "@/modules/d4h-i3/components/return-items-form-list";
import { isTeamModuleUsable } from "@/server/module-flags";
import { requireTeam } from "@/server/team-access";
import { HydrateClient, prefetch, prefetchInfinite, trpc } from "@/trpc/server";

type Props = PageProps<"/teams/[slug]/d4h-i3/forms/return-items">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: `Return Items ${TITLE_SEPARATOR} D4H I3` };

/** The caller's Return Items forms for members of the team's linked D4H team. */
export default function Team_D4HI3_ReturnItems_Page(props: Props) {
    return (
        <Std.Page>
            <Suspense fallback={<SaratogaList_Skeleton title="Return Items" actions={1} />}>
                <FormInstanceListLoader params={props.params} searchParams={props.searchParams} />
            </Suspense>
        </Std.Page>
    );
}

async function FormInstanceListLoader({
    params,
    searchParams,
}: Pick<Props, "params" | "searchParams">) {
    const { slug } = await params;
    // Cached per request, and shared with the layout's promise. It is the first await so a
    // non-grantee's page content never renders; read here for the ids.
    const { organization, team, settings } = await requireTeam(slug);
    // After `requireTeam`'s session read: flag evaluation needs a dynamic render.
    if (!(await isTeamModuleUsable(settings, "d4h-i3"))) return null;
    // Unlinked: the page shows the not-linked state in its frame. A UX state, not access
    // control: the procedures are the check.
    if (!team.d4h) return <TeamD4H_NotLinked />;

    const { tab } = await searchParams;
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
            <D4HI3Module_ReturnItems_FormInstanceList teamId={teamId} />
        </HydrateClient>
    );
}
