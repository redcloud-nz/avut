/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The home page hero: a small Personnel × Skill matrix, drawn the way Skill Track's matrix report
 * draws it, whose cells are recorded one after another on load. Made-up people and results; it
 * illustrates, it doesn't query. Colours are the report's status colours and mean only that.
 */

import { CircleCheckIcon, CircleXIcon, ClockIcon, MinusIcon, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";

import { HeroPanelFrame } from "@/components/marketing/hero-panels";
import { cn } from "@/lib/utils";

type Status = "current" | "expired" | "not-competent" | "not-assessed";

const STATUS: Record<Status, { label: string; icon: LucideIcon; className: string }> = {
    current: { label: "Current", icon: CircleCheckIcon, className: "text-success" },
    expired: { label: "Expired", icon: ClockIcon, className: "text-warning" },
    "not-competent": { label: "Not competent", icon: CircleXIcon, className: "text-destructive" },
    "not-assessed": {
        label: "Not assessed",
        icon: MinusIcon,
        className: "text-muted-foreground/50",
    },
};

// Made-up data for the illustration.
const PEOPLE = ["Aroha", "Ben", "Mere", "Sam", "Priya", "Tom", "Hemi"];

const c = "current",
    e = "expired",
    n = "not-competent",
    a = "not-assessed";

const GROUPS: { name: string; skills: { name: string; results: Status[] }[] }[] = [
    {
        name: "Light rescue",
        skills: [
            { name: "Ladder climb", results: [c, c, c, e, c, c, a] },
            { name: "Rope and knots", results: [c, c, e, c, c, n, a] },
            { name: "Casualty handling", results: [c, e, c, c, c, c, c] },
        ],
    },
    {
        name: "First aid",
        skills: [
            { name: "CPR", results: [c, c, c, c, e, c, c] },
            { name: "Bleeding control", results: [c, c, c, a, c, c, c] },
        ],
    },
    {
        name: "Comms",
        skills: [{ name: "Radio procedure", results: [c, c, c, c, c, c, a] }],
    },
];

/** Stagger between cells, so the whole grid lands in a little under two seconds. */
const STEP_MS = 38;

export function HeroMatrix() {
    let cell = 0;
    const tally: Record<Status, number> = {
        current: 0,
        expired: 0,
        "not-competent": 0,
        "not-assessed": 0,
    };
    for (const g of GROUPS) for (const s of g.skills) for (const r of s.results) tally[r] += 1;

    return (
        <HeroPanelFrame
            title="Response team skills"
            subtitle="Who's current, person by person"
            label="An example skill matrix: seven people across the top, six skills down the side, each cell showing whether that person is current, expired, not competent or not assessed."
            footer={
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {(Object.keys(STATUS) as Status[]).map((k) => {
                        const { icon: Icon, label, className: tone } = STATUS[k];
                        return (
                            <span key={k} className="inline-flex items-center gap-1.5">
                                <Icon className={cn("size-3.5", tone)} aria-hidden />
                                {tally[k]} {label.toLowerCase()}
                            </span>
                        );
                    })}
                </div>
            }
        >
            <table className="w-full border-collapse text-sm">
                <thead>
                    <tr>
                        <th className="w-full" />
                        {PEOPLE.map((p) => (
                            <th key={p} className="h-12 px-0.5 align-bottom font-normal sm:px-1">
                                <span className="inline-block origin-bottom-left translate-x-1/2 -rotate-45 whitespace-nowrap text-xs text-muted-foreground">
                                    {p}
                                </span>
                            </th>
                        ))}
                    </tr>
                </thead>
                {GROUPS.map((g) => (
                    <tbody key={g.name}>
                        <tr>
                            <th
                                colSpan={PEOPLE.length + 1}
                                className="pt-3 pb-1 text-left text-xs font-medium text-muted-foreground"
                            >
                                {g.name}
                            </th>
                        </tr>
                        {g.skills.map((s) => (
                            <tr key={s.name} className="border-t border-border/60">
                                <th className="py-1.5 pr-2 text-left leading-tight font-normal sm:pr-3 sm:whitespace-nowrap">
                                    {s.name}
                                </th>
                                {s.results.map((r, i) => {
                                    const { icon: Icon, label, className: tone } = STATUS[r];
                                    const delay = { animationDelay: `${cell++ * STEP_MS}ms` };
                                    return (
                                        <td key={PEOPLE[i]} className="px-0.5 text-center sm:px-1">
                                            <Icon
                                                aria-label={`${PEOPLE[i]}: ${label}`}
                                                className={cn(
                                                    "mx-auto size-4 motion-safe:animate-cell-in",
                                                    tone,
                                                )}
                                                style={delay as CSSProperties}
                                            />
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                ))}
            </table>
        </HeroPanelFrame>
    );
}
