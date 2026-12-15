/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { QueryClient } from "@tanstack/react-query";

import { trpc, type RouterInput } from "@/trpc/client";
import { createEffects, invalidate } from "@/trpc/mutation-effector";

/**
 * A standalone draft was submitted or discarded. Its own query is only marked stale: refetching it
 * now would be a NOT_FOUND.
 */
function draftGone(organizationId: string, formInstanceId: string) {
    return [
        invalidate(trpc.i3Audits.listDrafts.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.getDraft.queryFilter({ organizationId, formInstanceId }), {
            refetch: false,
        }),
    ];
}

/**
 * Cache effects for `i3Audits` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 */
export const i3AuditsEffects = createEffects<"i3Audits">()({
    // D4H changed (items marked LOST or created) and tasks were queued, so the differences (any
    // audit's of the same member), the task lists and the equipment views are all stale. Mirrors
    // `d4h-tasks-effects.ts`.
    applyFixes: ({ organizationId }) => [
        invalidate(trpc.i3Audits.listAuditDifferences.queryFilter({ organizationId })),
        invalidate(trpc.i3Audits.listCampaignDifferences.queryFilter({ organizationId })),
        invalidate(trpc.d4hTasks.listOpenTasks.queryFilter({ organizationId })),
        invalidate(trpc.d4hTasks.listItemTasks.queryFilter({ organizationId })),
        // Each task carries the audit's form instance.
        invalidate(trpc.forms.listFormInstanceTasks.queryFilter({ organizationId })),
        invalidate(trpc.d4hApi.getEquipmentItem.queryFilter({ organizationId })),
        invalidate(trpc.d4hApi.listMemberEquipment.queryFilter({ organizationId })),
        invalidate(trpc.d4hApi.listTeamIssuedEquipment.queryFilter({ organizationId })),
        invalidate(trpc.d4hApi.listEquipmentKindItems.queryFilter({ organizationId })),
        invalidate(trpc.d4hApi.listEquipmentItemContents.queryFilter({ organizationId })),
    ],
    discardDraft: ({ organizationId, formInstanceId }) => draftGone(organizationId, formInstanceId),
    // The form being filled in doesn't read its answers back (`useWorkingCopy`).
    saveDraft: ({ organizationId, formInstanceId }) => [
        invalidate(trpc.i3Audits.getDraft.queryFilter({ organizationId, formInstanceId }), {
            refetch: false,
        }),
    ],
    // The new draft joins the list, unless it was already there.
    startDraft: ({ organizationId }) => [
        invalidate(trpc.i3Audits.listDrafts.queryFilter({ organizationId })),
    ],
    // The draft becomes an audit.
    submitDraft: ({ organizationId, formInstanceId }) => [
        ...draftGone(organizationId, formInstanceId),
        invalidate(trpc.i3Audits.listAudits.queryFilter({ organizationId })),
    ],
});

/**
 * After a save or submit was refused because the draft has changed: read it as it is now, even if
 * the officer has left its page. Resolves with what's cached then, which is the old draft if the
 * read failed.
 */
export async function refetchDraft(
    client: QueryClient,
    { organizationId, formInstanceId }: RouterInput["i3Audits"]["getDraft"],
) {
    await client.invalidateQueries({
        ...trpc.i3Audits.getDraft.queryFilter({ organizationId, formInstanceId }),
        refetchType: "all",
    });
    return client.getQueryData(trpc.i3Audits.getDraft.queryKey({ organizationId, formInstanceId }));
}
