/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The hero showcase's Equipment and RSVPs panels, beside `HeroMatrix`. Made-up people and equipment; they
 * illustrate, they don't query. Each row arrives in turn when the panel is shown.
 */

import { BellRingIcon, CircleCheckIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

const STEP_MS = 140;

function stagger(i: number): CSSProperties {
    return { animationDelay: `${i * STEP_MS}ms` };
}

export function HeroPanelFrame({
    title,
    subtitle,
    footer,
    children,
    label,
}: {
    title: string;
    subtitle: string;
    footer: ReactNode;
    children: ReactNode;
    /** Describes the whole picture for screen readers. */
    label: string;
}) {
    return (
        <figure
            aria-label={label}
            className="flex h-full min-w-0 flex-col rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
        >
            <div className="mb-3">
                <div className="font-display text-lg leading-tight font-semibold">{title}</div>
                <div className="text-xs text-muted-foreground">{subtitle}</div>
            </div>
            <div className="flex-1">{children}</div>
            <figcaption className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                {footer}
            </figcaption>
        </figure>
    );
}

// Made-up audit.
const AUDIT: { item: string; finding: string | null; fix: string | null }[] = [
    { item: "Helmet, size M", finding: null, fix: null },
    { item: "Headlamp", finding: "Not in D4H", fix: "Create in D4H" },
    { item: "Handheld radio", finding: "Serial differs", fix: "Update serial" },
    { item: "Hi-vis vest, size L", finding: "Needs replacing", fix: "Add to needs report" },
    { item: "First aid kit", finding: "Doesn't have it", fix: "Mark lost in D4H" },
];

export function HeroEquipmentPanel() {
    const fixes = AUDIT.filter((r) => r.fix).length;
    return (
        <HeroPanelFrame
            title="Aroha Ngata's self-audit"
            subtitle="Her answers, compared with D4H"
            label="An example equipment self-audit: five items, one matching D4H and four with a difference and the fix AVUT suggests."
            footer={
                <div className="flex items-center justify-between gap-3">
                    <span>Fixes are applied only when you say so.</span>
                    <span className="rounded-md bg-primary px-2.5 py-1 font-medium text-primary-foreground">
                        Apply {fixes} fixes
                    </span>
                </div>
            }
        >
            <ul className="flex flex-col">
                {AUDIT.map((r, i) => (
                    <li
                        key={r.item}
                        style={stagger(i)}
                        className="grid grid-cols-[1fr_auto] items-center gap-x-3 border-t border-border/60 py-2.5 text-sm first:border-t-0 motion-safe:animate-row-in"
                    >
                        <span>{r.item}</span>
                        {r.finding ? (
                            <span className="rounded bg-warning-subtle px-1.5 py-0.5 text-xs text-warning-foreground">
                                {r.finding}
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-success">
                                <CircleCheckIcon className="size-3.5" aria-hidden />
                                Matches D4H
                            </span>
                        )}
                        {r.fix && (
                            <span className="col-span-2 text-xs text-muted-foreground">
                                {r.fix}
                            </span>
                        )}
                    </li>
                ))}
            </ul>
        </HeroPanelFrame>
    );
}

// Made-up training.
const REPLIES = { attending: 11, notAttending: 2 };
const QUIET = ["Ben Walker", "Sam Tuhiwai", "Kiri Rāwiri", "Tom Fale", "Hemi Parata"];

export function HeroRsvpPanel() {
    const total = REPLIES.attending + REPLIES.notAttending + QUIET.length;
    const pct = (n: number) => `${(n / total) * 100}%`;
    return (
        <HeroPanelFrame
            title="Rope rescue training"
            subtitle="Tuesday 7 pm, invitation in D4H"
            label="An example training invitation: eleven attending, two not, and five who haven't answered, each sent a reminder."
            footer="Anyone still quiet gets another reminder on Thursday at 6 pm."
        >
            <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="bg-success" style={{ width: pct(REPLIES.attending) }} />
                <div className="bg-destructive" style={{ width: pct(REPLIES.notAttending) }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>{REPLIES.attending} attending</span>
                <span>{REPLIES.notAttending} not attending</span>
                <span>{QUIET.length} haven&apos;t answered</span>
            </div>
            <ul className="mt-4 flex flex-col">
                {QUIET.map((name, i) => (
                    <li
                        key={name}
                        className="flex items-center justify-between border-t border-border/60 py-2.5 text-sm first:border-t-0"
                    >
                        <span>{name}</span>
                        <span
                            style={stagger(i + 2)}
                            className="inline-flex items-center gap-1.5 text-xs text-primary motion-safe:animate-row-in"
                        >
                            <BellRingIcon className="size-3.5" aria-hidden />
                            Reminder sent
                        </span>
                    </li>
                ))}
            </ul>
        </HeroPanelFrame>
    );
}
