/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { ChartColumnIcon, Grid3x3Icon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { ActionsCard } from "@/components/ui/record-card-actions";
import { useHasPermission } from "@/hooks/use-has-permission";
import { useOrganization } from "@/hooks/use-organization";
import { route } from "@/lib/routes";
import type { TeamId } from "@/lib/schemas/team";
import { trpc } from "@/trpc/client";

import { SkillTrack_CreateSession_Dialog } from "./create-session";

/**
 * Skill Track's action card for a team's page in Admin, which the route passes in as a slot.
 * Renders nothing when the module is off or the team isn't Active.
 */
export function SkillTrack_Team_ActionsCard({ teamId }: { teamId: TeamId }) {
    const organization = useOrganization();
    const { data: team } = useSuspenseQuery(
        trpc.teams.getTeam.queryOptions({ organizationId: organization.id, teamId }),
    );

    const canCreateSession = useHasPermission({ skillCheckSession: ["create"] });
    const canViewReports = useHasPermission({ skillCheck: ["view"], team: ["view"] });

    if (!organization.isModuleEnabled("skill-track") || team.status !== "Active") return null;

    const { slug } = organization;
    const competencyRoute = route("/orgs/[slug]/skill-track/reports/team", { slug });
    const matrixRoute = route("/orgs/[slug]/skill-track/reports/matrix", { slug });

    return (
        <ActionsCard title="Skill Track">
            {canCreateSession ? <SkillTrack_CreateSession_Dialog teamId={team.id} /> : null}
            {canViewReports ? (
                <Button variant="outline" asChild>
                    <Link href={`${competencyRoute}?team=${team.id}` as Route}>
                        <ChartColumnIcon /> Competency report
                    </Link>
                </Button>
            ) : null}
            {canViewReports ? (
                <Button variant="outline" asChild>
                    <Link href={`${matrixRoute}?team=${team.id}` as Route}>
                        <Grid3x3Icon /> Skill matrix
                    </Link>
                </Button>
            ) : null}
        </ActionsCard>
    );
}
