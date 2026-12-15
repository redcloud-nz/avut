/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { ActionsCard } from "@/components/ui/record-card-actions";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useTeam, useTeamSlug } from "@/hooks/use-team";
import { Permissions } from "@/lib/permissions";
import { route } from "@/lib/routes";
import { I3BundleId } from "@/lib/schemas/i3-bundle";

// The comparison reads the team's D4H members and items and `i3.listTemplateFits`.
const COMPARE_PERMISSIONS: Permissions = { d4hEquipment: ["view"], i3Item: ["issue"] };

/**
 * The team bundle page's link to its comparison with the team's linked D4H team. Renders nothing
 * without the comparison's permissions.
 */
export function D4HI3Module_TeamBundleCompare_ActionsCard({ bundleId }: { bundleId: I3BundleId }) {
    const team = useTeam();
    const slug = useTeamSlug();
    const canCompare = useHasPermission(COMPARE_PERMISSIONS);

    return (
        <ActionsCard
            title="Compare"
            description={`Which of ${team.name}'s members hold or are missing this bundle's templates.`}
        >
            {canCompare ? (
                <Button variant="outline" asChild>
                    <Link
                        href={route("/teams/[slug]/d4h-i3/bundles/[bundle_id]/compare", {
                            slug,
                            bundle_id: bundleId,
                        })}
                    >
                        Compare with Team
                    </Link>
                </Button>
            ) : null}
        </ActionsCard>
    );
}
