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
import { TeamId } from "@/lib/schemas/team";
import { cn } from "@/lib/utils";
import {
    deriveStatus,
    STATUS_BAR_COLORS,
    STATUS_LABELS,
    tallyStatuses,
    type CompetencyStatus,
} from "@/modules/skill-track/components/reports/competency-status";
import {
    ReportCellPopoversProvider,
    SkillInfoTrigger,
} from "@/modules/skill-track/components/reports/report-cell-popovers";
import { SkillTrack_ScopeDialogMenuItem } from "@/modules/skill-track/components/reports/scope-dialog-menu-item";
import { useSyntheticCompetencies } from "@/modules/skill-track/components/reports/synthetic-competency-data";
import { SkillTrack_TeamScopeDialog } from "@/modules/skill-track/components/reports/team-scope-dialog";
import { skillSectionLabel } from "@/modules/skill-track/lib/skill-sections";
import { trpc } from "@/trpc/client";

const STATUS_ORDER = ["current", "expired", "not-competent", "not-assessed"] as const;

// Must match the rendered height of `headCell` below (`h-9` = 36px) — the offset the
// sticky group headings pin beneath.
const HEADER_HEIGHT = 36;
const SKILL_COL_WIDTH = "45%";
const BAR_COL_WIDTH = "35%";
const PCT_COL_WIDTH = "20%";

// Opaque so cells scrolled beneath it stay hidden; the row hover is layered over the card
// colour as a gradient, since a translucent background would let them show through.
const stickyFirstCol =
    "sticky left-0 z-10 bg-card group-hover/row:bg-linear-to-r group-hover/row:from-accent/50 group-hover/row:to-accent/50";
const headCell = "h-9 border-b bg-card px-3 text-sm font-medium";

export function SkillTrack_TeamCompetencyReport({
    syntheticChecksEnabled,
    breadcrumbs,
    team,
}: {
    syntheticChecksEnabled: boolean;
    /** The page's ancestors, shown above the title. */
    breadcrumbs?: SaratogaBreadcrumb[];
    /** Fix the report to this team (team scope), with no scope picker. */
    team?: { id: TeamId; name: string };
}) {
    if (team) {
        return (
            <TeamCompetencyReportView
                teamId={team.id}
                scopeLabel={team.name}
                canChangeScope={false}
                syntheticChecksEnabled={syntheticChecksEnabled}
                breadcrumbs={breadcrumbs}
            />
        );
    }

    return (
        <OrgTeamCompetencyReport
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

/** The org-scope report, scoped by `?team=` (a team id, or `all`). */
function OrgTeamCompetencyReport({
    syntheticChecksEnabled,
    breadcrumbs,
}: {
    syntheticChecksEnabled: boolean;
    breadcrumbs?: SaratogaBreadcrumb[];
}) {
    const [team] = useQueryState("team");

    // An absent — or malformed — `?team=` means "nothing picked yet"; show the blank report
    // shell with the scope dialog forced open.
    if (team === null || (team !== "all" && !TeamId.schema.safeParse(team).success)) {
        return (
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <Saratoga.Title>Team Competency Report</Saratoga.Title>
                    <Saratoga.Actions>
                        <SkillTrack_TeamScopeDialog forceOpen label="Select a scope" />
                    </Saratoga.Actions>
                </Saratoga.Header>
                <Empty>
                    <EmptyDescription>
                        Select a team, or the whole organisation, to view competency gaps.
                    </EmptyDescription>
                </Empty>
            </Saratoga.Root>
        );
    }

    return (
        <OrgTeamCompetencyReportView
            teamParam={team}
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

/** Resolves `?team=` to the report's scope, labelled from the org's team list. */
function OrgTeamCompetencyReportView({
    teamParam,
    syntheticChecksEnabled,
    breadcrumbs,
}: {
    teamParam: string;
    syntheticChecksEnabled: boolean;
    breadcrumbs?: SaratogaBreadcrumb[];
}) {
    const organization = useOrganization();

    const parsedTeamId = TeamId.schema.safeParse(teamParam);
    const teamId = parsedTeamId.success ? parsedTeamId.data : undefined;

    const { data: teams } = useSuspenseQuery(
        trpc.teams.listTeams.queryOptions({ organizationId: organization.id }),
    );

    const scopeLabel = teamId
        ? (teams.find((team) => team.id === teamId)?.name ?? "Team")
        : "Whole Organization";

    return (
        <TeamCompetencyReportView
            teamId={teamId}
            scopeLabel={scopeLabel}
            canChangeScope
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

function TeamCompetencyReportView({
    teamId,
    scopeLabel,
    canChangeScope,
    syntheticChecksEnabled,
    breadcrumbs,
}: {
    /** Absent for the whole organisation. */
    teamId: TeamId | undefined;
    scopeLabel: string;
    /** Offer the scope dialog; off when the page fixes the team. */
    canChangeScope: boolean;
    syntheticChecksEnabled: boolean;
    breadcrumbs?: SaratogaBreadcrumb[];
}) {
    const organization = useOrganization();

    const {
        data: { personnel, skillPackages, skillGroups, skills, competencies: recordedCompetencies },
    } = useSuspenseQuery(
        trpc.skillChecks.getCompetencyMatrix.queryOptions({
            organizationId: organization.id,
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

    const [gapsOnly, setGapsOnly] = useState(false);
    const [showSkillDescription, setShowSkillDescription] = useState(false);

    // (assesseeId, skillId) -> competency, so each person/skill pair resolves in O(1).
    const competencyByKey = new Map(
        competencies.map((competency) => [
            `${competency.assesseeId}:${competency.skillId}`,
            competency,
        ]),
    );

    const total = personnel.length;

    // Per-skill status breakdown across every in-scope person. Not-assessed people count
    // toward the denominator, so an unchecked skill reads as "not assessed", not 100% current.
    const rows = skills.map((skill) => {
        const counts = tallyStatuses(
            personnel.map((person) =>
                deriveStatus(competencyByKey.get(`${person.id}:${skill.id}`)),
            ),
        );
        const currentPct = total === 0 ? 0 : Math.round((counts.current / total) * 100);
        return { skill, counts, currentPct };
    });

    const visibleRows = gapsOnly ? rows.filter((row) => row.counts.current < total) : rows;

    // One section per skill group, in package -> group -> skill order, flattened to a single
    // "Package · Group" level (matches the skill-matrix report). Empty groups are dropped.
    const groupSections = R.pipe(
        skillPackages,
        R.sortBy((skillPackage) => skillPackage.name),
        R.flatMap((skillPackage) =>
            R.pipe(
                skillGroups,
                R.filter((skillGroup) => skillGroup.skillPackageId === skillPackage.id),
                R.sortBy((skillGroup) => skillGroup.sequence),
                R.flatMap((skillGroup) => {
                    const groupRows = R.pipe(
                        visibleRows,
                        R.filter((row) => row.skill.skillGroupId === skillGroup.id),
                        R.sortBy((row) => row.skill.sequence),
                    );
                    if (groupRows.length === 0) return [];
                    return [
                        {
                            id: skillGroup.id,
                            label: skillSectionLabel(skillPackage, skillGroup),
                            rows: groupRows,
                        },
                    ];
                }),
            ),
        ),
    );

    return (
        <ReportCellPopoversProvider isSynthetic={isSynthetic}>
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <div className="min-w-0">
                        <Saratoga.Title>Team Competency Report</Saratoga.Title>
                        <Saratoga.Subtitle>
                            {scopeLabel} ({total} {total === 1 ? "person" : "people"}){" · "}
                            {rows.length} {rows.length === 1 ? "skill" : "skills"}
                        </Saratoga.Subtitle>
                    </div>
                    <Saratoga.Actions className="self-start">
                        {canChangeScope && <SkillTrack_TeamScopeDialog compact />}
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
                                        checked={gapsOnly}
                                        onCheckedChange={setGapsOnly}
                                    >
                                        <span>Only Gaps</span>
                                    </DropdownMenuCheckboxItem>
                                    <DropdownMenuCheckboxItem
                                        checked={showSkillDescription}
                                        onCheckedChange={setShowSkillDescription}
                                    >
                                        <span>Skill Description</span>
                                    </DropdownMenuCheckboxItem>
                                </DropdownMenuGroup>
                                {(canChangeScope || syntheticOpenMenuItem) && (
                                    <DropdownMenuSeparator className="sm:hidden" />
                                )}
                                {canChangeScope && <SkillTrack_ScopeDialogMenuItem />}
                                {syntheticOpenMenuItem}
                                <DropdownMenuSeparator />
                                <DropdownMenuGroup>{syntheticMenuItem}</DropdownMenuGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </Saratoga.Actions>
                </Saratoga.Header>

                {total === 0 ? (
                    <Empty>
                        <EmptyDescription>
                            There are no active personnel in this scope.
                        </EmptyDescription>
                    </Empty>
                ) : groupSections.length === 0 ? (
                    <Empty>
                        <EmptyDescription>
                            {gapsOnly
                                ? "Every assessable skill is current for everyone in scope."
                                : "This organization is not subscribed to any skill packages."}
                        </EmptyDescription>
                    </Empty>
                ) : (
                    // Clipped to round its corners without becoming a scroller, so the sticky
                    // header row pins to the top of the window.
                    <div className="overflow-clip rounded-md border bg-card">
                        <Glorious.Table className="w-full">
                            <colgroup>
                                <col style={{ width: SKILL_COL_WIDTH }} />
                                <col style={{ width: BAR_COL_WIDTH }} />
                                <col style={{ width: PCT_COL_WIDTH }} />
                            </colgroup>
                            <Glorious.TableHeader>
                                <th
                                    className={cn(
                                        stickyFirstCol,
                                        headCell,
                                        "top-0 z-30 border-r text-left",
                                    )}
                                >
                                    Skill
                                </th>
                                <th
                                    className={cn(headCell, "sticky top-0 z-20 border-r text-left")}
                                >
                                    Coverage
                                </th>
                                <th className={cn(headCell, "sticky top-0 z-20 text-center")}>
                                    Current
                                </th>
                            </Glorious.TableHeader>
                            {groupSections.map((section) => (
                                <Glorious.GroupSection
                                    key={section.id}
                                    label={section.label}
                                    headerOffset={HEADER_HEIGHT}
                                    colSpan={3}
                                >
                                    {section.rows.map(({ skill, counts, currentPct }) => (
                                        <tr key={skill.id} className="group/row hover:bg-accent/50">
                                            <th
                                                scope="row"
                                                className={cn(
                                                    stickyFirstCol,
                                                    "border-r border-b px-3 py-1.5 text-left align-top font-normal",
                                                )}
                                                title={skill.name}
                                            >
                                                <SkillInfoTrigger
                                                    skill={skill}
                                                    className="block w-full text-left hover:underline"
                                                >
                                                    <div className="truncate">{skill.name}</div>
                                                    {showSkillDescription && skill.description && (
                                                        <div className="truncate text-xs text-muted-foreground">
                                                            {skill.description}
                                                        </div>
                                                    )}
                                                </SkillInfoTrigger>
                                            </th>
                                            <td className="border-r border-b px-3 py-1.5 align-middle">
                                                <CompetencyBar counts={counts} total={total} />
                                            </td>
                                            <td className="border-b px-3 py-1.5 text-center align-middle text-sm tabular-nums">
                                                <span className="font-medium">{currentPct}%</span>{" "}
                                                <span className="text-muted-foreground">
                                                    ({counts.current}/{total})
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </Glorious.GroupSection>
                            ))}
                        </Glorious.Table>
                    </div>
                )}
            </Saratoga.Root>
        </ReportCellPopoversProvider>
    );
}

function CompetencyBar({
    counts,
    total,
}: {
    counts: Record<CompetencyStatus, number>;
    total: number;
}) {
    return (
        <div
            className="flex h-2 w-full overflow-hidden rounded-full"
            role="img"
            aria-label={STATUS_ORDER.map(
                (status) => `${counts[status]} ${STATUS_LABELS[status]}`,
            ).join(", ")}
        >
            {STATUS_ORDER.map((status) =>
                counts[status] === 0 ? null : (
                    <div
                        key={status}
                        className={STATUS_BAR_COLORS[status]}
                        style={{ width: `${(counts[status] / total) * 100}%` }}
                    />
                ),
            )}
        </div>
    );
}
