/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { TrashableEntityId } from "@/lib/trash-registry";
import { trpc } from "@/trpc/client";
import { createEffects, invalidate } from "@/trpc/mutation-effector";

/**
 * The routers whose queries a recovered or purged record of each type can appear in. A trash
 * mutation serves every entity type, so it can't `write()` one typed detail query the way the
 * per-entity `recoverX` effects do — it invalidates the owning routers' queries wholesale.
 */
const owningRouter = {
    // Team member lists and counts leave out people in the Rubbish bin.
    person: () => [trpc.personnel.pathFilter(), trpc.teams.pathFilter()],
    // Skill check sessions show their team; purging it leaves them org-wide (`SetNull`). The
    // scope switcher lists the caller's granted teams. A purge takes the team's I3 audit campaigns
    // and audits with it.
    team: () => [
        trpc.teams.pathFilter(),
        trpc.skillCheckSessions.pathFilter(),
        trpc.user.listTeamGrants.pathFilter(),
        trpc.i3AuditCampaigns.pathFilter(),
        trpc.i3Audits.pathFilter(),
    ],
    teamMembership: () => [trpc.teams.pathFilter()],
    // A bundle page shows its templates' names, status and D4H type.
    i3Template: () => [trpc.i3.pathFilter(), trpc.i3Bundles.pathFilter()],
    // Audit campaigns and audits show their bundle's name.
    i3Bundle: () => [
        trpc.i3Bundles.pathFilter(),
        trpc.i3AuditCampaigns.pathFilter(),
        trpc.i3Audits.pathFilter(),
    ],
    skillPackage: () => [trpc.skillPackageBuilder.pathFilter()],
    skillGroup: () => [trpc.skillPackageBuilder.pathFilter()],
    skill: () => [trpc.skillPackageBuilder.pathFilter()],
    // One in the Rubbish bin has no audits.
    i3AuditCampaign: () => [trpc.i3AuditCampaigns.pathFilter()],
} satisfies Record<TrashableEntityId, () => unknown[]>;

const trashCaches = (vars: { organizationId: string; type: TrashableEntityId }) => [
    invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
    ...owningRouter[vars.type]().map((filter) => invalidate(filter)),
];

/**
 * Cache effects for `trash` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 */
export const trashEffects = createEffects<"trash">()({
    purgeRecord: (vars) => trashCaches(vars),
    recoverRecord: (vars) => trashCaches(vars),
});
