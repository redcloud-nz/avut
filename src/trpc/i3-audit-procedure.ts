/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { ForbiddenError } from "@/lib/errors";

import { organizationProcedure } from "./init";

/**
 * Every I3 audit procedure is for system admins only (decision 15 of
 * `docs/plans/2026-11-25-kit-check-send.md`, kept by decision 8 of the campaigns plan): an org
 * member without the Better Auth `admin` role is refused, whatever their org roles.
 */
export const i3AuditProcedure = organizationProcedure({}, { allowSystemAdmin: true }).use(
    ({ ctx, next }) => {
        if (!ctx.isSystemAdmin) throw new ForbiddenError("Audits are for system admins only.");
        return next();
    },
);
