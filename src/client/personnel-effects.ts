/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { trpc } from "@/trpc/client";
import { createEffects, invalidate, write } from "@/trpc/mutation-effector";

/** Team member lists and counts leave out people who aren't Active, so a status change moves them. */
const teamMemberships = (vars: { organizationId: string }) =>
    invalidate(trpc.teams.listTeamMemberships.queryFilter({ organizationId: vars.organizationId }));

/**
 * Cache effects for `personnel` router mutations, keyed by procedure name.
 *
 * Passed as `meta.effects` on the corresponding `useMutation` call — see `useMutationEffector`.
 * Kept next to the mutations they cover rather than duplicated at each call site, since several
 * personnel actions (link/unlink in particular) touch queries owned by other routers.
 */
export const personnelEffects = createEffects<"personnel">()({
    archivePerson: (vars, { updated }) => [
        teamMemberships(vars),
        write(
            trpc.personnel.getPerson.queryKey({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
            updated,
        ),
        invalidate(
            trpc.personnel.listPersonnel.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    // A create can now also link the new person to an existing member (auto-link), so it
    // touches the same link-shaped queries `users.linkPerson` does.
    createPerson: (vars) => [
        invalidate(
            trpc.personnel.listPersonnel.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(
            trpc.personnel.listUnlinkedPersonnel.queryFilter({
                organizationId: vars.organizationId,
            }),
        ),
        invalidate(trpc.users.listPersonLinks.queryFilter({ organizationId: vars.organizationId })),
        invalidate(
            trpc.organizations.listMembers.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    deletePerson: (vars) => [
        teamMemberships(vars),
        invalidate(
            trpc.personnel.listPersonnel.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
    ],
    restorePerson: (vars, { updated }) => [
        teamMemberships(vars),
        write(
            trpc.personnel.getPerson.queryKey({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
            updated,
        ),
        invalidate(
            trpc.personnel.listPersonnel.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
    recoverPerson: (vars, { updated }) => [
        teamMemberships(vars),
        write(
            trpc.personnel.getPerson.queryKey({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
            updated,
        ),
        invalidate(
            trpc.personnel.listPersonnel.queryFilter({ organizationId: vars.organizationId }),
        ),
        invalidate(trpc.trash.listTrash.queryFilter({ organizationId: vars.organizationId })),
    ],
    updatePerson: (vars, { updated }) => [
        write(
            trpc.personnel.getPerson.queryKey({
                organizationId: vars.organizationId,
                personId: vars.personId,
            }),
            updated,
        ),
        invalidate(
            trpc.personnel.listPersonnel.queryFilter({ organizationId: vars.organizationId }),
        ),
    ],
});
