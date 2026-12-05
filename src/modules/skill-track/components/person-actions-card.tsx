/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ChartColumnIcon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { useSuspenseQuery } from "@tanstack/react-query";

import { ObjectIcons } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionsCard } from "@/components/ui/record-card-actions";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import { PersonId } from "@/lib/schemas/person";
import {
    createCheckPermissions,
    SkillTrack_CreateCheck_DialogContent,
} from "@/modules/skill-track/components/create-check";
import { trpc } from "@/trpc/client";

/**
 * Skill Track's action card for a person's page in Admin, which the route passes in as a slot.
 * Renders nothing when the module is off or the person isn't Active.
 */
export function SkillTrack_Person_ActionsCard({ personId }: { personId: PersonId }) {
    const organization = useOrganization();
    const { data: person } = useSuspenseQuery(
        trpc.personnel.getPerson.queryOptions({ organizationId: organization.id, personId }),
    );

    const [action, setAction] = useQueryState(
        "action",
        parseAsStringLiteral(["create-check"] as const),
    );
    const canCreateCheck = useHasPermission(createCheckPermissions("organization"));
    const canViewChecks = useHasPermission({ skillCheck: ["view"] });

    if (!organization.isModuleEnabled("skill-track") || person.status !== "Active") return null;

    function handleOpenChange(open: boolean) {
        void setAction(open ? "create-check" : null, { history: open ? "push" : "replace" });
    }

    const reportRoute = route("/orgs/[slug]/skill-track/reports/person", {
        slug: organization.slug,
    });

    return (
        <>
            <ActionsCard title="Skill Track">
                {canCreateCheck ? (
                    <Button variant="outline" onClick={() => handleOpenChange(true)}>
                        <ObjectIcons.Create /> Add skill check
                    </Button>
                ) : null}
                {canViewChecks ? (
                    <Button variant="outline" asChild>
                        <Link href={`${reportRoute}?person=${person.id}` as Route}>
                            <ChartColumnIcon /> Competency report
                        </Link>
                    </Button>
                ) : null}
            </ActionsCard>

            {canCreateCheck && (
                <Dialog open={action === "create-check"} onOpenChange={handleOpenChange}>
                    <SkillTrack_CreateCheck_DialogContent
                        assesseeId={person.id}
                        onDone={() => handleOpenChange(false)}
                    />
                </Dialog>
            )}
        </>
    );
}
