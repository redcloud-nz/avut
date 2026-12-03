/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { trpc } from "@/trpc/client";
import { createEffects, invalidate } from "@/trpc/mutation-effector";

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
});
