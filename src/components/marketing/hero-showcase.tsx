/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The home page hero's picture: a few of AVUT's tools, one at a time, behind tabs. It moves on by
 * itself until someone picks a tab, and not at all for reduced motion. Each panel remounts when
 * it's shown, so its own load animation plays again. The panels are rendered by the server and
 * passed in.
 */

"use client";

import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

const ADVANCE_MS = 6000;

export function HeroShowcase({
    panels,
    className,
}: {
    panels: { id: string; label: string; content: ReactNode }[];
    className?: string;
}) {
    const [active, setActive] = useState(0);
    const [auto, setAuto] = useState(true);

    useEffect(() => {
        if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const t = window.setTimeout(() => setActive((i) => (i + 1) % panels.length), ADVANCE_MS);
        return () => window.clearTimeout(t);
    }, [active, auto, panels.length]);

    const panel = panels[active]!;

    return (
        <div className={cn("flex flex-col gap-3", className)}>
            <div role="tablist" aria-label="Some of the tools" className="flex gap-5 self-start">
                {panels.map((p, i) => (
                    <button
                        key={p.id}
                        type="button"
                        role="tab"
                        id={`hero-tab-${p.id}`}
                        aria-selected={i === active}
                        aria-controls={`hero-panel-${p.id}`}
                        onClick={() => {
                            setAuto(false);
                            setActive(i);
                        }}
                        className={cn(
                            "relative rounded-sm pb-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                            i === active
                                ? "text-foreground"
                                : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {p.label}
                        {/* The active tab's underline. While the showcase moves on by itself it
                            fills over the interval, so you can see when it'll change. */}
                        {i === active && (
                            <span
                                key={`${p.id}-${auto}`}
                                aria-hidden
                                className={cn(
                                    "absolute inset-x-0 bottom-0 h-0.5 origin-left rounded-full bg-primary",
                                    auto && "motion-safe:animate-tab-progress",
                                )}
                            />
                        )}
                    </button>
                ))}
            </div>
            <div
                key={panel.id}
                role="tabpanel"
                id={`hero-panel-${panel.id}`}
                aria-labelledby={`hero-tab-${panel.id}`}
                className="md:h-[480px]"
            >
                {panel.content}
            </div>
        </div>
    );
}
