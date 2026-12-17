/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { addWeeks, differenceInCalendarWeeks, startOfWeek } from "date-fns";
import { ChevronRightIcon, CircleCheckIcon } from "lucide-react";
import { type Route } from "next";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrganization } from "@/hooks/use-organization";
import { usePreferences } from "@/hooks/use-preferences";
import { formatSessionWhen } from "@/lib/session-timing";
import { cn } from "@/lib/utils";
import { type RouterOutput } from "@/trpc/client";

/*
 * The pieces the org and team dashboards are built from: what needs attention, what's coming
 * up, the run of skill checks, and a strip of totals. Each dashboard reads its own data and
 * passes it in; these only lay it out.
 */

export type DashboardSession = RouterOutput["skillCheckSessions"]["listSessions"][number];
export type DashboardInvitation = RouterOutput["invitations"]["listInvitations"][number];
export type DashboardCheck = RouterOutput["skillChecks"]["listSkillChecks"][number];

export interface AttentionRow {
    key: string;
    title: string;
    description: string;
    href: Route;
}

function useFormatWhen() {
    const organization = useOrganization();
    const { display } = usePreferences();
    const orgZone = organization.settings.general.timeZone;
    return (startsAt: string | Date, endsAt: string | Date | null) =>
        formatSessionWhen(startsAt, endsAt, { orgZone, prefs: display });
}

/** Whether a session has a date and that date (its end, if it has one) is past. */
function isHeld(session: DashboardSession, now: number) {
    return (
        session.startsAt !== null && new Date(session.endsAt ?? session.startsAt).getTime() <= now
    );
}

/**
 * Rows for sessions that have been held but not approved: their checks don't count until they
 * are. Each links to the session's Review page.
 */
export function useAwaitingApprovalRows(
    sessions: DashboardSession[] | null,
    now: number,
    reviewHref: (session: DashboardSession) => Route,
): AttentionRow[] {
    const formatWhen = useFormatWhen();
    return (sessions ?? [])
        .filter((session) => session.status === "Draft" && isHeld(session, now))
        .map((session) => ({
            key: session.id,
            title: `${session.name || "Session"} is waiting for approval`,
            description: formatWhen(session.startsAt!, session.endsAt),
            href: reviewHref(session),
        }));
}

/** Rows for invitations not yet accepted, and for those that expired unanswered. */
export function useInvitationRows(
    invitations: DashboardInvitation[] | null,
    now: number,
    href: Route,
): AttentionRow[] {
    const { formatDate } = usePreferences();
    const pending = (invitations ?? []).filter((invitation) => invitation.status === "pending");
    const waiting = pending.filter((invitation) => new Date(invitation.expiresAt).getTime() > now);
    const expired = pending.length - waiting.length;

    const rows: AttentionRow[] = [];
    if (waiting.length > 0) {
        const oldest = waiting.reduce((a, b) => (a.createdAt < b.createdAt ? a : b));
        rows.push({
            key: "invitations-waiting",
            title:
                waiting.length === 1
                    ? "1 invitation hasn't been accepted"
                    : `${waiting.length} invitations haven't been accepted`,
            description: `${waiting.length === 1 ? "Sent" : "Oldest sent"} ${formatDate(oldest.createdAt)}`,
            href,
        });
    }
    if (expired > 0) {
        rows.push({
            key: "invitations-expired",
            title:
                expired === 1 ? "1 invitation has expired" : `${expired} invitations have expired`,
            description: expired === 1 ? "Resend or cancel it" : "Resend or cancel them",
            href,
        });
    }
    return rows;
}

export function NeedsAttentionCard({ rows }: { rows: AttentionRow[] }) {
    return (
        <Card className="gap-3">
            <CardHeader>
                <CardTitle>Needs attention</CardTitle>
            </CardHeader>
            <CardContent>
                {rows.length === 0 ? (
                    <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                        <CircleCheckIcon className="size-4 text-success" />
                        Nothing is waiting on anyone.
                    </p>
                ) : (
                    <ul className="-mx-3 flex flex-col">
                        {rows.map((row) => (
                            <li key={row.key}>
                                <RowLink href={row.href}>
                                    <ItemContent>
                                        <ItemTitle>{row.title}</ItemTitle>
                                        <ItemDescription>{row.description}</ItemDescription>
                                    </ItemContent>
                                </RowLink>
                            </li>
                        ))}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}

/**
 * The next four planned sessions, each with a calendar leaf. `showTeam` names each session's
 * team, for the org dashboard; a team's own dashboard leaves it out.
 */
export function ComingUpCard({
    sessions,
    now,
    sessionHref,
    sessionsHref,
    showTeam = false,
}: {
    sessions: DashboardSession[];
    now: number;
    sessionHref: (session: DashboardSession) => Route;
    sessionsHref: Route;
    showTeam?: boolean;
}) {
    const organization = useOrganization();
    const formatWhen = useFormatWhen();

    const upcoming = sessions
        .filter(
            (session) => session.status === "Draft" && session.startsAt && !isHeld(session, now),
        )
        .sort((a, b) => (a.startsAt! < b.startsAt! ? -1 : 1))
        .slice(0, 4);

    return (
        <Card className="gap-3">
            <CardHeader>
                <CardTitle>Coming up</CardTitle>
            </CardHeader>
            <CardContent>
                {upcoming.length === 0 ? (
                    <p className="py-2 text-sm text-muted-foreground">
                        No sessions are planned.{" "}
                        <Link
                            href={sessionsHref}
                            className="text-foreground underline-offset-2 hover:underline"
                        >
                            Go to Sessions
                        </Link>
                    </p>
                ) : (
                    <ul className="-mx-3 flex flex-col">
                        {upcoming.map((session) => (
                            <li key={session.id}>
                                <RowLink href={sessionHref(session)}>
                                    <DateChip
                                        date={session.startsAt!}
                                        timeZone={organization.settings.general.timeZone}
                                    />
                                    <ItemContent>
                                        <ItemTitle>{session.name || "Session"}</ItemTitle>
                                        <ItemDescription>
                                            {[
                                                formatWhen(session.startsAt!, session.endsAt),
                                                showTeam ? session.team?.name : null,
                                            ]
                                                .filter(Boolean)
                                                .join(", ")}
                                        </ItemDescription>
                                    </ItemContent>
                                </RowLink>
                            </li>
                        ))}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}

/** A tear-off calendar leaf: the month above the day, in the organization's time zone. */
function DateChip({ date, timeZone }: { date: string | Date; timeZone: string }) {
    const value = new Date(date);
    const month = value.toLocaleString("en-NZ", { month: "short", timeZone });
    const day = value.toLocaleString("en-NZ", { day: "numeric", timeZone });
    return (
        <div
            aria-hidden
            className="flex w-11 shrink-0 flex-col items-center overflow-hidden rounded-md border bg-card"
        >
            <span className="w-full bg-primary py-0.5 text-center text-[0.65rem] leading-none font-medium text-primary-foreground">
                {month}
            </span>
            <span className="py-1 font-heading text-lg leading-none font-semibold">{day}</span>
        </div>
    );
}

function RowLink({ href, children }: { href: Route; children: ReactNode }) {
    return (
        <Item asChild size="sm">
            <Link href={href}>
                {children}
                <ItemActions>
                    <ChevronRightIcon className="size-4 text-muted-foreground" />
                </ItemActions>
            </Link>
        </Item>
    );
}

/** How many weeks of check activity the trend shows: about six months, as its headline says. */
const TREND_WEEKS = 26;

/** The skill checks of the last six months: how many, when the latest was, and a bar a week. */
export function ChecksActivityCard({
    checks,
    now,
    checksHref,
}: {
    checks: DashboardCheck[];
    now: number;
    checksHref: Route;
}) {
    const { formatDate } = usePreferences();
    const { weeks, inWindow, latest, firstWeek } = useMemo(() => tally(checks, now), [checks, now]);
    const peak = Math.max(1, ...weeks);

    return (
        <Card className="gap-4">
            <CardHeader>
                <CardTitle>Skill checks</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-end">
                <div className="flex flex-col gap-1">
                    <span className="font-heading text-4xl leading-none font-semibold tabular-nums">
                        {inWindow}
                    </span>
                    <span className="text-sm text-muted-foreground">in the last six months</span>
                    <span className="mt-2 text-sm text-muted-foreground">
                        {latest ? `Last recorded ${formatDate(latest)}` : "None recorded yet"}
                    </span>
                    <Link href={checksHref} className="text-sm underline-offset-2 hover:underline">
                        All checks
                    </Link>
                </div>
                <figure className="flex min-w-0 flex-col gap-1.5">
                    <div
                        role="img"
                        aria-label={`Checks per week over the last ${TREND_WEEKS} weeks`}
                        className="flex h-20 items-end gap-[3px]"
                    >
                        {weeks.map((count, i) => (
                            <div
                                key={i}
                                title={`Week of ${formatDate(addWeeks(firstWeek, i))}: ${count}`}
                                className={cn(
                                    "min-w-0 flex-1 rounded-[2px]",
                                    count > 0 ? "bg-primary/80" : "bg-border",
                                )}
                                style={{ height: count > 0 ? `${(count / peak) * 100}%` : 2 }}
                            />
                        ))}
                    </div>
                    <figcaption className="flex justify-between text-xs text-muted-foreground">
                        <span>{formatDate(firstWeek)}</span>
                        <span>Checks a week</span>
                        <span>This week</span>
                    </figcaption>
                </figure>
            </CardContent>
        </Card>
    );
}

function tally(checks: DashboardCheck[], nowMs: number) {
    const thisWeek = startOfWeek(new Date(nowMs), { weekStartsOn: 1 });
    const firstWeek = addWeeks(thisWeek, -(TREND_WEEKS - 1));
    const weeks = Array.from({ length: TREND_WEEKS }, () => 0);
    let inWindow = 0;
    let latest: Date | null = null;

    for (const check of checks) {
        // Only checks that count: not drafts in a session still waiting for approval, nor
        // excluded or pending ones.
        if (check.status !== "Include") continue;
        const checkedAt = new Date(check.checkedAt);
        if (!latest || checkedAt > latest) latest = checkedAt;
        const week = differenceInCalendarWeeks(checkedAt, firstWeek, { weekStartsOn: 1 });
        if (week >= 0 && week < TREND_WEEKS) {
            weeks[week] += 1;
            inWindow += 1;
        }
    }
    return { weeks, inWindow, latest, firstWeek };
}

/** The dashboard's totals: a quiet strip of {@link Total} links below the panels. */
export function TotalsStrip({ children }: { children: ReactNode }) {
    return (
        <section aria-label="Totals" className="border-t pt-5">
            <ul className="flex flex-wrap gap-x-10 gap-y-4">{children}</ul>
        </section>
    );
}

export function Total({
    value,
    label,
    href,
}: {
    value: number | string;
    label: string;
    href: Route;
}) {
    return (
        <li>
            <Link
                href={href}
                className="group flex flex-col gap-1 rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
                <span className="font-heading text-2xl leading-none font-semibold tabular-nums">
                    {value}
                </span>
                <span className="text-sm text-muted-foreground group-hover:text-foreground">
                    {label}
                </span>
            </Link>
        </li>
    );
}

export function TotalSkeleton() {
    return (
        <li>
            <Skeleton className="h-11 w-20" />
        </li>
    );
}

export function PanelsSkeleton() {
    return (
        <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="h-40 rounded-xl" />
        </div>
    );
}
