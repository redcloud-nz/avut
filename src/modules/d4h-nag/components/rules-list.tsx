/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import Link from "next/link";

import { useSuspenseQuery } from "@tanstack/react-query";

import { Ranger } from "@/components/blocks/ranger";
import { Saratoga } from "@/components/blocks/saratoga";
import { TeamLink } from "@/components/entity-links/team-link";
import { Protect } from "@/components/protect";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { useScopedRoute } from "@/hooks/use-scoped-route";
import { useOptionalTeam } from "@/hooks/use-team";
import type { D4HNagRuleListItem } from "@/lib/schemas/d4h-nag";
import { describeWindow } from "@/modules/d4h-nag/lib/describe-window";
import { describePausedReason } from "@/modules/d4h-nag/lib/paused-reason";
import { trpc } from "@/trpc/client";

import { D4HNag_CreateRule_Dialog } from "./create-rule-dialog";

/**
 * The organization's reminder rules. In team scope, only the team's, without the team's name (the
 * team is the scope).
 */
export function D4HNag_Rules_List() {
    const organization = useOrganization();
    const team = useOptionalTeam();
    const scopedRoute = useScopedRoute();
    const { formatRelativeDateTime } = usePreferences();

    const { data: rules, dataUpdatedAt } = useSuspenseQuery(
        trpc.d4hNag.listRules.queryOptions({ organizationId: organization.id, teamId: team?.id }),
    );

    return (
        <Saratoga.Root>
            <Saratoga.Header>
                <Saratoga.Title>Rules</Saratoga.Title>
                <Saratoga.Actions>
                    <Protect permissions={{ d4hNag: ["update"] }}>
                        <D4HNag_CreateRule_Dialog />
                    </Protect>
                </Saratoga.Actions>
            </Saratoga.Header>

            <Ranger.List
                id="d4h-nag-rules"
                noun="rules"
                // Already in order: by team, then day and time.
                records={rules}
                recordsUpdatedAt={dataUpdatedAt}
                rowLink={(rule) => ({
                    href: scopedRoute(
                        {
                            organization: "/orgs/[slug]/d4h-nag/rules/[rule_id]",
                            team: "/teams/[slug]/d4h-nag/rules/[rule_id]",
                        },
                        { rule_id: rule.id },
                    ),
                    sharedName: `d4h-nag-rule-name-${rule.id}`,
                    queryKey: trpc.d4hNag.getRule.queryKey({
                        organizationId: organization.id,
                        ruleId: rule.id,
                    }),
                })}
                columns={[
                    {
                        id: "schedule",
                        header: "When",
                        cell: (rule) => rule.schedule,
                        search: (rule) => rule.schedule,
                    },
                    // The team is the scope in team scope.
                    ...(team
                        ? []
                        : [
                              {
                                  id: "team",
                                  header: "Team",
                                  cell: (rule: D4HNagRuleListItem) => <TeamLink team={rule.team} />,
                                  search: (rule: D4HNagRuleListItem) => rule.team.name,
                                  stacked: true,
                              },
                          ]),
                    {
                        id: "window",
                        header: "Window",
                        cell: (rule) => describeWindow(rule.lookAheadHours),
                    },
                    {
                        id: "status",
                        header: "Status",
                        cell: ({ pausedReason }) =>
                            pausedReason ? (
                                <span title={describePausedReason(pausedReason).description}>
                                    {describePausedReason(pausedReason).label}
                                </span>
                            ) : (
                                "Enabled"
                            ),
                        search: ({ pausedReason }) =>
                            pausedReason ? describePausedReason(pausedReason).label : "Enabled",
                        stacked: true,
                    },
                    {
                        id: "lastRun",
                        header: "Last Run",
                        cell: ({ lastRun }) => {
                            if (!lastRun) return "Never";

                            const when = formatRelativeDateTime(lastRun.startedAt);
                            return (
                                <Link
                                    href={scopedRoute(
                                        {
                                            organization: "/orgs/[slug]/d4h-nag/runs/[run_id]",
                                            team: "/teams/[slug]/d4h-nag/runs/[run_id]",
                                        },
                                        { run_id: lastRun.id },
                                    )}
                                    className="hover:underline"
                                >
                                    {lastRun.status === "Completed"
                                        ? when
                                        : `${when} (${lastRun.status})`}
                                </Link>
                            );
                        },
                    },
                ]}
            />
        </Saratoga.Root>
    );
}
