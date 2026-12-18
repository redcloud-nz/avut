/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { Maximize2Icon } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useState, type CSSProperties } from "react";
import * as R from "remeda";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Glorious } from "@/components/blocks/glorious";
import { Saratoga, type SaratogaBreadcrumb } from "@/components/blocks/saratoga";
import { DropdownMenuTriggerIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
    DiagonalColumnHeader,
    diagonalHeaderOverhang,
    DiagonalLeadColumnHeader,
} from "@/components/ui/diagonal-column-header";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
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
    StatusIcon,
    StatusLegend,
    tallyStatuses,
} from "@/modules/skill-track/components/reports/competency-status";
import {
    CheckDetailsTrigger,
    ReportCellPopoversProvider,
    SkillInfoTrigger,
} from "@/modules/skill-track/components/reports/report-cell-popovers";
import { SkillTrack_ScopeDialogMenuItem } from "@/modules/skill-track/components/reports/scope-dialog-menu-item";
import { useSyntheticCompetencies } from "@/modules/skill-track/components/reports/synthetic-competency-data";
import { SkillTrack_TeamScopeDialog } from "@/modules/skill-track/components/reports/team-scope-dialog";
import { skillSectionLabel } from "@/modules/skill-track/lib/skill-sections";
import { trpc, type RouterOutput } from "@/trpc/client";

type CompetencyMatrix = RouterOutput["skillChecks"]["getCompetencyMatrix"];
type Competency = CompetencyMatrix["competencies"][number];

// Opaque so cells scrolled beneath it stay hidden; the row hover is layered over the card
// colour as a gradient, since a translucent background would let them show through.
const stickyFirstCol =
    "sticky left-0 z-10 bg-card group-hover/row:bg-linear-to-r group-hover/row:from-accent/50 group-hover/row:to-accent/50";

// `PERSON_HEADER_HEIGHT` must match the height `DiagonalColumnHeader` actually renders
// for `headerHeight` — it's the offset the sticky group headings pin beneath.
const PERSON_HEADER_HEIGHT = 130;
const SKILL_COL_WIDTH = 220;
// The row-heading cell's chrome — the trigger's `px-3` (24px) plus the cell's `border-r` (1px).
// The label box is narrowed by this so the column stays SKILL_COL_WIDTH, the width
// `DiagonalLeadColumnHeader` draws its slanted edge at; any wider and a gap opens between it
// and the first diagonal column.
const SKILL_CELL_CHROME = 25;
const PERSON_COL_WIDTH = 50;

/**
 * Column hover for the matrix: when any person cell in column `i` is hovered, tint every cell
 * in that column and its diagonal header, and colour the person's name. One `:has()` rule per
 * column, scoped to the table carrying `data-column-hover`, so hovering re-renders nothing.
 * Pairs with the row hover for a crosshair. The header tint is a gradient over its opaque
 * background, which has to keep covering the cells scrolled beneath the sticky header.
 */
function columnHoverCss(columnCount: number): string {
    return Array.from({ length: columnCount }, (_, i) => {
        const hovered = `[data-column-hover]:has(td[data-col="${i}"]:hover)`;
        return [
            `${hovered} td[data-col="${i}"] { background-color: var(--column-hover); }`,
            `${hovered} th[data-col="${i}"] [data-slot="diagonal-column-header-bg"] { background-image: linear-gradient(var(--column-hover), var(--column-hover)); }`,
            `${hovered} th[data-col="${i}"] [data-slot="diagonal-column-header-label"] { color: var(--accent-foreground); }`,
        ].join("\n");
    }).join("\n");
}

export function SkillTrack_SkillMatrixReport({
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
            <SkillMatrixReportView
                teamId={team.id}
                scopeLabel={team.name}
                canChangeScope={false}
                syntheticChecksEnabled={syntheticChecksEnabled}
                breadcrumbs={breadcrumbs}
            />
        );
    }

    return (
        <OrgSkillMatrixReport
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

/** The org-scope report, scoped by `?team=` (a team id, or `all`). */
function OrgSkillMatrixReport({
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
                    <Saratoga.Title>Personnel × Skill Matrix Report</Saratoga.Title>
                    <Saratoga.Actions>
                        <SkillTrack_TeamScopeDialog forceOpen label="Select a scope" />
                    </Saratoga.Actions>
                </Saratoga.Header>
                <Empty>
                    <EmptyDescription>
                        Select a team, or the whole organisation, to view the matrix.
                    </EmptyDescription>
                </Empty>
            </Saratoga.Root>
        );
    }

    return (
        <OrgSkillMatrixReportView
            teamParam={team}
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

/** Resolves `?team=` to the report's scope, labelled from the org's team list. */
function OrgSkillMatrixReportView({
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
        <SkillMatrixReportView
            teamId={teamId}
            scopeLabel={scopeLabel}
            canChangeScope
            syntheticChecksEnabled={syntheticChecksEnabled}
            breadcrumbs={breadcrumbs}
        />
    );
}

function SkillMatrixReportView({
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

    const [showSkillDescription, setShowSkillDescription] = useState(false);
    const [showStatusCounts, setShowStatusCounts] = useState(true);

    const {
        competencies,
        isSynthetic,
        syntheticActions,
        syntheticMenuItem,
        syntheticOpenMenuItem,
    } = useSyntheticCompetencies(skills, personnel, recordedCompetencies, syntheticChecksEnabled);

    const competencyByKey = new Map(
        competencies.map((competency) => [
            `${competency.assesseeId}:${competency.skillId}`,
            competency,
        ]),
    );

    const people = R.sortBy(personnel, (person) => person.name);

    // Status breakdown across every person × skill cell (personnel.length × skills.length).
    const cellCounts = tallyStatuses(
        personnel.flatMap((person) =>
            skills.map((skill) => deriveStatus(competencyByKey.get(`${person.id}:${skill.id}`))),
        ),
    );

    // One section per skill group, in package -> group -> skill order. Each renders as its own
    // <tbody> so the group's sticky header releases at the section boundary when scrolling.
    const groupSections = R.pipe(
        skillPackages,
        R.sortBy((skillPackage) => skillPackage.name),
        R.flatMap((skillPackage) =>
            R.pipe(
                skillGroups,
                R.filter((skillGroup) => skillGroup.skillPackageId === skillPackage.id),
                R.sortBy((skillGroup) => skillGroup.sequence),
                R.flatMap((skillGroup) => {
                    const groupSkills = R.pipe(
                        skills,
                        R.filter((skill) => skill.skillGroupId === skillGroup.id),
                        R.sortBy((skill) => skill.sequence),
                    );
                    if (groupSkills.length === 0) return [];
                    return [
                        {
                            id: skillGroup.id,
                            label: skillSectionLabel(skillPackage, skillGroup),
                            skills: groupSkills,
                        },
                    ];
                }),
            ),
        ),
    );

    const isEmpty = people.length === 0 || skills.length === 0;

    // EXPLORE(shell-design): the page shows a preview of the matrix on a standard sheet;
    // `?view=full` opens it full screen, where it scrolls both ways.
    const [view, setView] = useQueryState("view", parseAsStringLiteral(["full"] as const));

    const table = (
        <SkillMatrixTable
            people={people}
            groupSections={groupSections}
            competencyByKey={competencyByKey}
            showSkillDescription={showSkillDescription}
        />
    );

    return (
        <ReportCellPopoversProvider isSynthetic={isSynthetic}>
            <Saratoga.Root>
                {breadcrumbs && <Saratoga.Breadcrumbs items={breadcrumbs} />}
                <Saratoga.Header>
                    <div className="min-w-0">
                        <Saratoga.Title>Personnel × Skill Matrix Report</Saratoga.Title>
                        <Saratoga.Subtitle>
                            <div>
                                {scopeLabel} ({people.length}{" "}
                                {people.length === 1 ? "person" : "people"})
                                <span className="hidden sm:inline">{" · "}</span>
                                <br className="inline sm:hidden" />
                                {skills.length} {skills.length === 1 ? "skill" : "skills"}
                            </div>
                            {showStatusCounts && (
                                <StatusLegend counts={cellCounts} className="mt-1" />
                            )}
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
                                        checked={showSkillDescription}
                                        onCheckedChange={setShowSkillDescription}
                                    >
                                        <span>Skill Description</span>
                                    </DropdownMenuCheckboxItem>
                                    <DropdownMenuCheckboxItem
                                        checked={showStatusCounts}
                                        onCheckedChange={setShowStatusCounts}
                                    >
                                        <span>Status Counts</span>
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

                {isEmpty ? (
                    <Empty>
                        <EmptyDescription>
                            {people.length === 0
                                ? "There are no active personnel in this scope."
                                : "This organization is not subscribed to any skill packages."}
                        </EmptyDescription>
                    </Empty>
                ) : (
                    <div className="relative h-125 overflow-hidden rounded-md border bg-card">
                        {/* Inert: a preview, so its cells open nothing; the button over it opens
                            the matrix full screen. */}
                        <div inert className="w-max">
                            {view === "full" ? null : table}
                        </div>
                        <div
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 right-0 w-32 bg-linear-to-l from-card to-transparent"
                        />
                        <div
                            aria-hidden
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-linear-to-t from-card to-transparent"
                        />
                        <button
                            type="button"
                            onClick={() => setView("full", { history: "push" })}
                            className="group absolute inset-0 flex cursor-zoom-in items-end justify-center pb-6 outline-none"
                        >
                            <span className="inline-flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm font-medium shadow-sm group-hover:bg-accent group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50">
                                <Maximize2Icon className="size-4" />
                                Open full screen
                            </span>
                        </button>
                    </div>
                )}
            </Saratoga.Root>
            <Dialog
                open={view === "full"}
                onOpenChange={(open) => {
                    if (!open) setView(null, { history: "replace" });
                }}
            >
                <DialogContent className="sm:h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)] sm:max-w-none">
                    <DialogHeader>
                        <DialogTitle>Personnel × Skill Matrix</DialogTitle>
                        <DialogDescription>
                            {scopeLabel} ({people.length}{" "}
                            {people.length === 1 ? "person" : "people"}) · {skills.length}{" "}
                            {skills.length === 1 ? "skill" : "skills"}
                        </DialogDescription>
                    </DialogHeader>
                    {/* Scrolls both ways; the sticky header row and skill column pin to it. */}
                    <div className="min-h-0 flex-1 overflow-auto border-t [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)]">
                        {/* Room on the right for the last name, which leans out past the table. */}
                        <div
                            className="w-max"
                            style={{
                                paddingRight: diagonalHeaderOverhang(PERSON_HEADER_HEIGHT) + 16,
                            }}
                        >
                            {table}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </ReportCellPopoversProvider>
    );
}

/** The matrix itself: a skill per row, a person per column, a status icon in each cell. */
function SkillMatrixTable({
    people,
    groupSections,
    competencyByKey,
    showSkillDescription,
}: {
    people: CompetencyMatrix["personnel"];
    groupSections: { id: string; label: string; skills: CompetencyMatrix["skills"] }[];
    competencyByKey: Map<string, Competency>;
    showSkillDescription: boolean;
}) {
    return (
        <>
            <style>{columnHoverCss(people.length)}</style>
            <Glorious.Table
                data-column-hover
                style={
                    {
                        "--column-hover": "color-mix(in oklab, var(--accent) 50%, transparent)",
                    } as CSSProperties
                }
            >
                <colgroup>
                    <col style={{ width: SKILL_COL_WIDTH }} />
                    {people.map((person) => (
                        <col key={person.id} style={{ width: PERSON_COL_WIDTH }} />
                    ))}
                </colgroup>
                <Glorious.TableHeader>
                    <th className={cn(stickyFirstCol, "top-0 z-30 p-0")}>
                        <DiagonalLeadColumnHeader
                            label="Skill"
                            headerHeight={PERSON_HEADER_HEIGHT}
                            columnWidth={SKILL_COL_WIDTH}
                        />
                    </th>
                    {people.map((person, i) => (
                        <th
                            key={person.id}
                            data-col={i}
                            className="sticky top-0 z-20 p-0 font-medium border-b"
                        >
                            <DiagonalColumnHeader
                                label={person.name}
                                headerHeight={PERSON_HEADER_HEIGHT}
                                columnWidth={PERSON_COL_WIDTH}
                            />
                        </th>
                    ))}
                </Glorious.TableHeader>
                {groupSections.map((section) => (
                    <Glorious.GroupSection
                        key={section.id}
                        label={section.label}
                        headerOffset={PERSON_HEADER_HEIGHT}
                        colSpan={people.length + 1}
                    >
                        {section.skills.map((skill) => (
                            <tr key={skill.id} className="group/row hover:bg-accent/50">
                                <th
                                    scope="row"
                                    className={cn(
                                        stickyFirstCol,
                                        "border-r border-b p-0 align-top font-normal",
                                    )}
                                    title={skill.name}
                                >
                                    <SkillInfoTrigger
                                        skill={skill}
                                        className="block px-3 py-1.5 text-left hover:underline"
                                    >
                                        <div
                                            style={{
                                                width: SKILL_COL_WIDTH - SKILL_CELL_CHROME,
                                            }}
                                            className="max-w-full"
                                        >
                                            <div className="truncate">{skill.name}</div>
                                            {showSkillDescription && skill.description && (
                                                <div className="truncate text-xs text-muted-foreground">
                                                    {skill.description}
                                                </div>
                                            )}
                                        </div>
                                    </SkillInfoTrigger>
                                </th>
                                {people.map((person, i) => {
                                    const competency = competencyByKey.get(
                                        `${person.id}:${skill.id}`,
                                    );
                                    const status = deriveStatus(competency);
                                    return (
                                        <td
                                            key={person.id}
                                            data-col={i}
                                            className={cn(
                                                "border-b px-2 py-1.5 text-center",
                                                i > 0 && "border-l",
                                                i === people.length - 1 && "border-r",
                                            )}
                                        >
                                            {competency ? (
                                                <CheckDetailsTrigger
                                                    competency={competency}
                                                    className="mx-auto block cursor-pointer hover:opacity-80"
                                                >
                                                    <StatusIcon
                                                        status={status}
                                                        className="mx-auto"
                                                    />
                                                </CheckDetailsTrigger>
                                            ) : (
                                                <StatusIcon status={status} className="mx-auto" />
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </Glorious.GroupSection>
                ))}
            </Glorious.Table>
        </>
    );
}
