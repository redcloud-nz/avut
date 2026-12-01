/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useEffect, useMemo, useRef } from "react";

import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    useReactTable,
} from "@tanstack/react-table";

import { Kaga } from "@/components/blocks/kaga";
import { Saratoga } from "@/components/blocks/saratoga";
import { EntityLink } from "@/components/entity-links/entity-link";
import { TeamLink } from "@/components/entity-links/team-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import {
    DataItem,
    DataItemDateValue,
    DataItemTitle,
    DataItemValue,
    DataList,
} from "@/components/ui/data-item";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { Spinner } from "@/components/ui/spinner";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { useOptionalTeam } from "@/hooks/use-team";
import type {
    D4HNagOutcome,
    D4HNagRecipientItem,
    D4HNagRuleId,
    D4HNagRunDetail,
    D4HNagRunId,
} from "@/lib/schemas/d4h-nag";
import { describeRunTrigger } from "@/modules/d4h-nag/lib/describe-run-trigger";
import { trpc } from "@/trpc/client";

/** How often the page refetches while the run is still `Running`. */
const RUNNING_REFETCH_MS = 3000;

/**
 * A recipient's outcome in words. `Pending` means "send in progress" while the run is running, and
 * "sent, unconfirmed" once it has finished: the email went out but recording it failed.
 */
function describeOutcome(outcome: D4HNagOutcome, running: boolean): string {
    switch (outcome) {
        case "Pending":
            return running ? "Sending…" : "Sent, unconfirmed";
        case "Sent":
            return "Sent";
        case "Failed":
            return "Failed";
        case "SkippedNoEmail":
            return "Skipped: no email";
        case "SkippedOptedOut":
            return "Skipped: opted out";
        case "SkippedAlreadyReminded":
            return "Skipped: already reminded";
        case "DryRun":
            return "Would send";
    }
}

/**
 * The run's rule as its page's heading names it: the schedule, after the team's name in org scope.
 * `null` once the rule is deleted.
 */
function useRuleLabel(run: D4HNagRunDetail): string | null {
    // In team scope, the team is the scope, so the rule page's heading leaves its name out.
    const team = useOptionalTeam();
    if (run.ruleSchedule === null) return null;
    return team ? run.ruleSchedule : `${run.teamName}: ${run.ruleSchedule}`;
}

/** Builds the link to a rule's page in the current scope. */
function useRulePageHref() {
    const scopedRoute = useScopedRoute();
    return (ruleId: D4HNagRuleId) =>
        scopedRoute(
            {
                organization: "/orgs/[slug]/d4h-nag/rules/[rule_id]",
                team: "/teams/[slug]/d4h-nag/rules/[rule_id]",
            },
            { rule_id: ruleId },
        );
}

const OUTCOMES: D4HNagOutcome[] = [
    "Sent",
    "Pending",
    "Failed",
    "DryRun",
    "SkippedNoEmail",
    "SkippedOptedOut",
    "SkippedAlreadyReminded",
];

/**
 * One run: its window, trigger, status and rule, and every recipient it considered. While the run
 * is in progress (Run now and Dry run finish in the background) the page refetches until it ends.
 */
export function D4HNag_Run_Content({ runId }: { runId: D4HNagRunId }) {
    const organization = useOrganization();
    const team = useOptionalTeam();
    const queryClient = useQueryClient();
    const scopedRoute = useScopedRoute();
    const rulePageHref = useRulePageHref();

    const { data: run } = useSuspenseQuery(
        trpc.d4hNag.getRun.queryOptions(
            { organizationId: organization.id, runId },
            {
                refetchInterval: (query) =>
                    query.state.data?.status === "Running" ? RUNNING_REFETCH_MS : false,
            },
        ),
    );

    const running = run.status === "Running";

    // The runs table and the rules list cache the run as `Running`; refresh them once it ends.
    const wasRunning = useRef(running);
    useEffect(() => {
        if (wasRunning.current && !running) {
            void queryClient.invalidateQueries(
                trpc.d4hNag.listRuns.queryFilter({ organizationId: organization.id }),
            );
            void queryClient.invalidateQueries(
                trpc.d4hNag.listRules.queryFilter({ organizationId: organization.id }),
            );
        }
        wasRunning.current = running;
    }, [running, queryClient, organization.id]);

    const kind = run.dryRun ? "Dry Run" : "Run";
    // In team scope, the team is the scope.
    const title = team ? kind : `${kind}: ${run.teamName}`;
    const ruleLabel = useRuleLabel(run);

    return (
        <Saratoga.Root>
            <Saratoga.Breadcrumbs
                items={[
                    {
                        label: "Rules",
                        href: scopedRoute(
                            { organization: "/orgs/[slug]/d4h-nag", team: "/teams/[slug]/d4h-nag" },
                            {},
                        ),
                    },
                    ...(run.ruleId && ruleLabel
                        ? [{ label: ruleLabel, href: rulePageHref(run.ruleId) }]
                        : []),
                ]}
            />
            <Saratoga.Header>
                <Saratoga.Title>{title}</Saratoga.Title>
            </Saratoga.Header>

            <Saratoga.Columns>
                <Saratoga.Column slot="main">
                    <RunDetails_Card run={run} />
                </Saratoga.Column>
                <Saratoga.Column slot="secondary">
                    <RunStatus_Alert run={run} />
                    <RunCounts_Card run={run} />
                </Saratoga.Column>
            </Saratoga.Columns>

            <section className="space-y-3 pt-4">
                <h2 className="text-lg font-semibold tracking-tight">Recipients</h2>
                <Recipients_Table run={run} />
            </section>
        </Saratoga.Root>
    );
}

function RunDetails_Card({ run }: { run: D4HNagRunDetail }) {
    const team = useOptionalTeam();
    const { formatDateTime } = usePreferences();
    const ruleLabel = useRuleLabel(run);
    const rulePageHref = useRulePageHref();

    return (
        <RecordCard label="Run">
            <CardContent>
                <DataList>
                    <RecordCardId label="Run ID" id={run.id} />
                    <DataItem>
                        <DataItemTitle>Rule</DataItemTitle>
                        <DataItemValue>
                            {run.ruleId && ruleLabel ? (
                                <EntityLink
                                    href={rulePageHref(run.ruleId)}
                                    title={ruleLabel}
                                    type="Reminder rule"
                                />
                            ) : (
                                <span className="text-muted-foreground">Deleted rule</span>
                            )}
                        </DataItemValue>
                    </DataItem>
                    {!team && (
                        <DataItem>
                            <DataItemTitle>Team</DataItemTitle>
                            <DataItemValue>
                                <TeamLink team={{ id: run.teamId, name: run.teamName }} />
                            </DataItemValue>
                        </DataItem>
                    )}
                    <DataItem>
                        <DataItemTitle>Window</DataItemTitle>
                        <DataItemValue>
                            {formatDateTime(run.windowStart)} to {formatDateTime(run.windowEnd)}
                        </DataItemValue>
                    </DataItem>
                    <DataItem>
                        <DataItemTitle>Trigger</DataItemTitle>
                        <DataItemValue>
                            {describeRunTrigger(run.trigger)}
                            {run.startedBy && (
                                <span className="text-muted-foreground">
                                    {" "}
                                    by {run.startedBy.name}
                                </span>
                            )}
                        </DataItemValue>
                    </DataItem>
                    <DataItem>
                        <DataItemTitle>Dry Run</DataItemTitle>
                        <DataItemValue>{run.dryRun ? "Yes: nothing was sent" : "No"}</DataItemValue>
                    </DataItem>
                    <DataItem>
                        <DataItemTitle>Started</DataItemTitle>
                        <DataItemDateValue date={run.startedAt} />
                    </DataItem>
                    {run.completedAt && (
                        <DataItem>
                            <DataItemTitle>Finished</DataItemTitle>
                            <DataItemDateValue date={run.completedAt} />
                        </DataItem>
                    )}
                </DataList>
            </CardContent>
        </RecordCard>
    );
}

function RunStatus_Alert({ run }: { run: D4HNagRunDetail }) {
    if (run.status === "Running") {
        return (
            <Alert icon={<Spinner />}>
                <AlertTitle>In progress</AlertTitle>
                <AlertDescription>
                    {run.dryRun
                        ? "Checking who would be reminded. This page updates when it finishes."
                        : "Sending reminders. This page updates when it finishes."}
                </AlertDescription>
            </Alert>
        );
    }
    if (run.status === "Failed") {
        return (
            <Alert variant="destructive">
                <AlertTitle>Failed</AlertTitle>
                <AlertDescription>{run.error ?? "The run failed."}</AlertDescription>
            </Alert>
        );
    }
    return (
        <Alert variant="success">
            <AlertTitle>Completed</AlertTitle>
        </Alert>
    );
}

function RunCounts_Card({ run }: { run: D4HNagRunDetail }) {
    return (
        <Card>
            <CardContent>
                <DataList>
                    <DataItem inline>
                        <DataItemTitle>Exercises</DataItemTitle>
                        <DataItemValue>{run.exercisesFound}</DataItemValue>
                    </DataItem>
                    <DataItem inline>
                        {/* A dry run counts the reminders it would have sent (its `DryRun` rows). */}
                        <DataItemTitle>{run.dryRun ? "Would Send" : "Sent"}</DataItemTitle>
                        <DataItemValue>{run.sentCount}</DataItemValue>
                    </DataItem>
                    <DataItem inline>
                        <DataItemTitle>Skipped</DataItemTitle>
                        <DataItemValue>{run.skippedCount}</DataItemValue>
                    </DataItem>
                    <DataItem inline>
                        <DataItemTitle>Failed</DataItemTitle>
                        <DataItemValue>{run.failedCount}</DataItemValue>
                    </DataItem>
                </DataList>
            </CardContent>
        </Card>
    );
}

/** The run's recipients, filterable by exercise and outcome. */
function Recipients_Table({ run }: { run: D4HNagRunDetail }) {
    const { formatDateTime } = usePreferences();
    const running = run.status === "Running";

    const exerciseOptions = useMemo(() => {
        const seen = new Map<number, string>();
        for (const recipient of run.recipients) {
            if (!seen.has(recipient.d4hExerciseId)) {
                seen.set(
                    recipient.d4hExerciseId,
                    `${recipient.exerciseTitle} (${formatDateTime(recipient.exerciseStartsAt)})`,
                );
            }
        }
        return [...seen].map(([value, label]) => ({ value, label }));
    }, [run.recipients, formatDateTime]);

    const columns = useMemo(
        () =>
            Kaga.defineColumns<D4HNagRecipientItem>((columnHelper) => [
                columnHelper.accessor("d4hExerciseId", {
                    header: "Exercise",
                    cell: (ctx) => ctx.row.original.exerciseTitle,
                    sortingFn: (a, b) =>
                        a.original.exerciseTitle.localeCompare(b.original.exerciseTitle),
                    enableSorting: true,
                    enableGlobalFilter: false,
                    enableColumnFilter: true,
                    filterFn: Kaga.filterFns.oneOf,
                    meta: { columnOptions: exerciseOptions },
                }),
                columnHelper.accessor("exerciseStartsAt", {
                    header: "Starts",
                    cell: (ctx) => formatDateTime(ctx.getValue()),
                    enableSorting: true,
                    enableGlobalFilter: false,
                    enableColumnFilter: false,
                }),
                columnHelper.accessor("memberName", {
                    header: "Member",
                    enableSorting: true,
                    enableGlobalFilter: true,
                    enableColumnFilter: false,
                }),
                columnHelper.accessor("email", {
                    header: "Email",
                    cell: (ctx) =>
                        ctx.getValue() ?? <span className="text-muted-foreground">None</span>,
                    enableSorting: true,
                    enableGlobalFilter: true,
                    enableColumnFilter: false,
                }),
                columnHelper.accessor("outcome", {
                    header: "Outcome",
                    cell: (ctx) => {
                        const outcome = ctx.getValue();
                        const label = describeOutcome(outcome, running);
                        if (outcome === "Failed") {
                            return <span className="text-destructive">{label}</span>;
                        }
                        if (outcome.startsWith("Skipped")) {
                            return <span className="text-muted-foreground">{label}</span>;
                        }
                        return label;
                    },
                    enableSorting: true,
                    enableGlobalFilter: false,
                    enableColumnFilter: true,
                    filterFn: Kaga.filterFns.oneOf,
                    meta: {
                        columnOptions: OUTCOMES.filter((outcome) =>
                            run.recipients.some((recipient) => recipient.outcome === outcome),
                        ).map((outcome) => ({
                            value: outcome,
                            label: describeOutcome(outcome, running),
                        })),
                    },
                }),
            ]),
        [exerciseOptions, formatDateTime, running, run.recipients],
    );

    // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table returns non-memoizable functions
    const table = useReactTable({
        data: run.recipients,
        columns,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        globalFilterFn: "includesString",
        initialState: {
            pagination: { pageIndex: 0, pageSize: Kaga.DEFAULT_PAGE_SIZE },
        },
    });

    return (
        <div>
            <Kaga.TableToolbar table={table} />
            <Kaga.Table table={table} />
            <Kaga.TablePagination table={table} />
        </div>
    );
}
