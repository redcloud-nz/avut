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
 * the officer has left its page. Resolves once it's in the cache.
 */
export function refetchDraft(
    client: QueryClient,
    { organizationId, formInstanceId }: RouterInput["i3Audits"]["getDraft"],
) {
    return client.invalidateQueries({
        ...trpc.i3Audits.getDraft.queryFilter({ organizationId, formInstanceId }),
        refetchType: "all",
    });
}

/**
 * Saves the answers of one of the officer's standalone drafts. As with `saveRequestFormMutation`
 * (`i3-audit-campaigns-effects.ts`), they go into the cached draft as the save is sent, so leaving
 * the form and coming back never seeds it from older answers. A save refused because the draft has
 * changed refetches it; one refused because it's gone, the list too. Then the caller's `onError` runs.
 */
export function saveDraftMutation({
    onError,
}: Pick<
    NonNullable<Parameters<typeof trpc.i3Audits.saveDraft.mutationOptions>[0]>,
    "onError"
> = {}) {
    return trpc.i3Audits.saveDraft.mutationOptions({
        async onMutate({ organizationId, formInstanceId, formData, version }, { client }) {
            const queryKey = trpc.i3Audits.getDraft.queryKey({ organizationId, formInstanceId });
            // So a refetch already on its way doesn't overwrite these answers with older ones.
            await client.cancelQueries({ queryKey });
            client.setQueryData(queryKey, (old) => old && { ...old, answers: formData, version });
        },
        // The same answers, with the version the server gave them.
        onSuccess(version, { organizationId, formInstanceId, formData }, _result, { client }) {
            const queryKey = trpc.i3Audits.getDraft.queryKey({ organizationId, formInstanceId });
            client.setQueryData(queryKey, (old) => old && { ...old, answers: formData, version });
        },
        async onError(error, variables, result, context) {
            const { organizationId, formInstanceId } = variables;
            if (error.data?.code === "CONFLICT") await refetchDraft(context.client, variables);
            if (error.data?.code === "NOT_FOUND") {
                void context.client.invalidateQueries(
                    trpc.i3Audits.getDraft.queryFilter({ organizationId, formInstanceId }),
                );
                void context.client.invalidateQueries(
                    trpc.i3Audits.listDrafts.queryFilter({ organizationId }),
                );
            }
            return onError?.(error, variables, result, context);
        },
    });
}
