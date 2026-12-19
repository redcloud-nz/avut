/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useQueryState } from "nuqs";
import { useState } from "react";
import * as R from "remeda";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Glorious } from "@/components/blocks/glorious";
import { Saratoga, type SaratogaBreadcrumb } from "@/components/blocks/saratoga";
import { DropdownMenuTriggerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { SkillId } from "@/lib/schemas/skill";
import { TeamId } from "@/lib/schemas/team";
import { cn } from "@/lib/utils";
import {
    deriveStatus,
    STATUS_RANK,
    StatusBadge,
    StatusLegend,
    tallyStatuses,
} from "@/modules/skill-track/components/reports/competency-status";
import {
    CheckDetailsTrigger,
    ReportCellPopoversProvider,
} from "@/modules/skill-track/components/reports/report-cell-popovers";
import { SkillTrack_ScopeDialogMenuItem } from "@/modules/skill-track/components/reports/scope-dialog-menu-item";
import { SkillTrack_SkillScopeDialog } from "@/modules/skill-track/components/reports/skill-scope-dialog";
import { useSyntheticCompetencies } from "@/modules/skill-track/components/reports/synthetic-competency-data";
import { trpc } from "@/trpc/client";

// Opaque so cells scrolled beneath it stay hidden; the row hover is layered over the card
// colour as a gradient, since a translucent background would let them show through.
const stickyFirstCol =
    "sticky left-0 z-10 bg-card group-hover/row:bg-linear-to-r group-hover/row:from-accent/50 group-hover/row:to-accent/50";
const headCell = "h-9 border-b bg-card px-3 text-sm font-medium";

export function SkillTrack_SkillCoverageReport({
    syntheticChecksEnabled,
    breadcrumbs,
    team,
}: {
    syntheticChecksEnabled: boolean;
    /** The page's ancestors, shown above the title. */
    breadcrumbs?: SaratogaBreadcrumb[];
    /** Fix the report to this team (team scope): the skill dialog offers no team filter. */
    team?: { id: TeamId; name: string };
}) {
    const [skillParam] = useQueryState("skill");
    const parsedSkillId = skillParam ? SkillId.schema.safeParse(skillParam) : undefined;

    // An absent — or malformed — `?skill=` means "nothing picked yet"; show the blank report
    // shell with the scope dialog forced open.
    if (!parsedSkillId?.success) {
        return (
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <Saratoga.Title>Skill Coverage Report</Saratoga.Title>
                    <Saratoga.Actions>
                        <SkillTrack_SkillScopeDialog
                            forceOpen
                            label="Select a skill"
                            hideTeamSelect={!!team}
                        />
                    </Saratoga.Actions>
                </Saratoga.Header>
                <Empty>
                    <EmptyDescription>
                        Select a skill to see who currently holds it.
                    </EmptyDescription>
                </Empty>
            </Saratoga.Root>
        );
    }

    if (team) {
        return (
            <SkillCoverageReportView
                skillId={parsedSkillId.data}
                teamId={team.id}
                scopeLabel={team.name}
                fixedTeam
                syntheticChecksEnabled={syntheticChecksEnabled}
                breadcrumbs={breadcrumbs}
            />
        );
    }

    return (
        <OrgSkillCoverageReportView
            skillId={parsedSkillId.data}
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

/** Resolves `?team=` (absent = whole organisation) to the scope, labelled from the team list. */
function OrgSkillCoverageReportView({
    skillId,
    syntheticChecksEnabled,
    breadcrumbs,
}: {
    skillId: SkillId;
    syntheticChecksEnabled: boolean;
    breadcrumbs?: SaratogaBreadcrumb[];
}) {
    const organization = useOrganization();

    const [teamParam] = useQueryState("team");

    const parsedTeamId = teamParam ? TeamId.schema.safeParse(teamParam) : undefined;
    const teamId = parsedTeamId?.success ? parsedTeamId.data : undefined;

    const { data: teams } = useSuspenseQuery(
        trpc.teams.listTeams.queryOptions({ organizationId: organization.id }),
    );

    const scopeLabel = teamId
        ? (teams.find((team) => team.id === teamId)?.name ?? "Team")
        : "Whole Organization";

    return (
        <SkillCoverageReportView
            skillId={skillId}
            teamId={teamId}
            scopeLabel={scopeLabel}
            fixedTeam={false}
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

function SkillCoverageReportView({
    skillId,
    teamId,
    scopeLabel,
    fixedTeam,
    syntheticChecksEnabled,
    breadcrumbs,
}: {
    skillId: SkillId;
    /** Absent for the whole organisation. */
    teamId: TeamId | undefined;
    scopeLabel: string;
    /** The page fixes the team, so the skill dialog offers no team filter. */
    fixedTeam: boolean;
    syntheticChecksEnabled: boolean;
    breadcrumbs?: SaratogaBreadcrumb[];
}) {
    const organization = useOrganization();
    const { formatDate } = usePreferences();

    const {
        data: { personnel, skills, competencies: recordedCompetencies },
    } = useSuspenseQuery(
        trpc.skillChecks.getCompetencyMatrix.queryOptions({
            organizationId: organization.id,
            skillId,
            teamId,
        }),
    );

    const {
        competencies,
        isSynthetic,
        syntheticActions,
        syntheticMenuItem,
        syntheticOpenMenuItem,
    } = useSyntheticCompetencies(skills, personnel, recordedCompetencies, syntheticChecksEnabled);

    const [showStatusCounts, setShowStatusCounts] = useState(true);

    const skill = skills.find((candidate) => candidate.id === skillId);

    const competencyByAssessee = new Map(
        competencies.map((competency) => [competency.assesseeId, competency]),
    );

    const rows = R.pipe(
        personnel,
        R.map((person) => {
            const competency = competencyByAssessee.get(person.id);
            return {
                id: person.id,
                name: person.name,
                competency,
                status: deriveStatus(competency),
                checkedAt: competency?.checkedAt ?? null,
            };
        }),
        // Default "worst first" so coverage gaps surface at the top, name as the tiebreaker.
        R.sortBy([(row) => STATUS_RANK[row.status], "desc"], [(row) => row.name, "asc"]),
    );

    const counts = tallyStatuses(rows.map((row) => row.status));

    return (
        <ReportCellPopoversProvider isSynthetic={isSynthetic}>
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <div className="min-w-0">
                        <Saratoga.Title>Skill Coverage Report</Saratoga.Title>
                        <Saratoga.Subtitle>
                            <div>
                                {skill ? skill.name : "Unknown Skill"}
                                <span className="hidden sm:inline">{" · "}</span>
                                <br className="inline sm:hidden" />
                                {scopeLabel} ({rows.length}{" "}
                                {rows.length === 1 ? "person" : "people"})
                            </div>
                            {showStatusCounts && (
                                <StatusLegend counts={counts} mark="badge" className="mt-1" />
                            )}
                        </Saratoga.Subtitle>
                    </div>
                    <Saratoga.Actions className="self-start">
                        <SkillTrack_SkillScopeDialog compact hideTeamSelect={fixedTeam} />
                        {syntheticActions}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost">
                                    <DropdownMenuTriggerIcon />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent size="lg" align="end">
                                <DropdownMenuGroup>
                                    <DropdownMenuLabel>Show</DropdownMenuLabel>
                                    <DropdownMenuCheckboxItem
                                        checked={showStatusCounts}
                                        onCheckedChange={setShowStatusCounts}
                                    >
                                        <span>Status Counts</span>
                                    </DropdownMenuCheckboxItem>
                                </DropdownMenuGroup>
                                <DropdownMenuSeparator className="sm:hidden" />
                                <SkillTrack_ScopeDialogMenuItem />
                                {syntheticOpenMenuItem}
                                <DropdownMenuSeparator />
                                <DropdownMenuGroup>{syntheticMenuItem}</DropdownMenuGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </Saratoga.Actions>
                </Saratoga.Header>

                {!skill ? (
                    <Empty>
                        <EmptyDescription>
                            That skill is not in any of this organisation&apos;s subscribed
                            packages.
                        </EmptyDescription>
                    </Empty>
                ) : rows.length === 0 ? (
                    <Empty>
                        <EmptyDescription>
                            There are no active personnel in this scope.
                        </EmptyDescription>
                    </Empty>
                ) : (
                    // Clipped to round its corners without becoming a scroller, so the sticky
                    // header row pins to the top of the window.
                    <div className="overflow-clip rounded-md border bg-card">
                        <Glorious.Table className="w-full">
                            <colgroup>
                                <col className="w-[60%] sm:w-[50%]" />
                                <col className="w-[40%] sm:w-[25%]" />
                                <col className="hidden sm:table-column sm:w-[25%]" />
                            </colgroup>
                            <Glorious.TableHeader>
                                <th
                                    className={cn(
                                        stickyFirstCol,
                                        headCell,
                                        "top-0 z-30 border-r text-left",
                                    )}
                                >
                                    Name
                                </th>
                                <th
                                    className={cn(
                                        headCell,
                                        "sticky top-0 z-20 text-center sm:border-r",
                                    )}
                                >
                                    Status
                                </th>
                                <th
                                    className={cn(
                                        headCell,
                                        "sticky top-0 z-20 hidden text-center sm:table-cell",
                                    )}
                                >
                                    Last Checked
                                </th>
                            </Glorious.TableHeader>
                            <tbody>
                                {rows.map((row) => (
                                    <tr key={row.id} className="group/row hover:bg-accent/50">
                                        <th
                                            scope="row"
                                            className={cn(
                                                stickyFirstCol,
                                                "truncate border-r border-b px-3 py-1.5 text-left align-middle font-normal",
                                            )}
                                            title={row.name}
                                        >
                                            {row.name}
                                        </th>
                                        <td className="border-b px-3 py-1.5 text-center align-middle sm:border-r">
                                            {row.competency ? (
                                                <CheckDetailsTrigger
                                                    competency={row.competency}
                                                    className="cursor-pointer hover:opacity-80"
                                                >
                                                    <StatusBadge status={row.status} />
                                                </CheckDetailsTrigger>
                                            ) : (
                                                <StatusBadge status={row.status} />
                                            )}
                                        </td>
                                        <td className="hidden border-b px-3 py-1.5 text-center align-middle text-sm text-muted-foreground tabular-nums sm:table-cell">
                                            {row.checkedAt ? formatDate(row.checkedAt) : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Glorious.Table>
                    </div>
                )}
            </Saratoga.Root>
        </ReportCellPopoversProvider>
    );
}
