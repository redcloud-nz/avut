/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Scratch: candidate body faces (the app-wide `--font-sans`), each under Saira Semi Condensed
 * headings, in public-page prose and in dense app UI. Throwaway: delete before
 * explore/public-pages merges.
 */

import {
    Atkinson_Hyperlegible_Next,
    IBM_Plex_Sans,
    Inter,
    Saira,
    Saira_Semi_Condensed,
} from "next/font/google";

import { cn } from "@/lib/utils";

const heading = Saira_Semi_Condensed({ subsets: ["latin"], weight: ["600"] });

const inter = Inter({ subsets: ["latin"] });
const plex = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"] });
const atkinson = Atkinson_Hyperlegible_Next({ subsets: ["latin"], weight: ["400", "500", "600"] });
const saira = Saira({ subsets: ["latin"], weight: ["400", "500", "600"] });

const FACES = [
    { name: "Inter (current)", note: "Neutral UI workhorse.", className: inter.className },
    {
        name: "IBM Plex Sans",
        note: "Engineered, a little industrial; sits close to Saira's technical feel.",
        className: plex.className,
    },
    {
        name: "Atkinson Hyperlegible Next",
        note: "Built for legibility: I l 1 and O 0 are unmistakable.",
        className: atkinson.className,
    },
    {
        name: "Saira",
        note: "The heading face's own family, at normal width.",
        className: saira.className,
    },
];

// Made-up rows.
const ROWS = [
    { name: "Aroha Ngata", item: "Handheld radio", serial: "SN-1l0O-4417", status: "Matches D4H" },
    {
        name: "Ben Walker",
        item: "Helmet, size M",
        serial: "HM-00I1-2093",
        status: "Serial differs",
    },
    { name: "Kiri Rāwiri", item: "Headlamp", serial: "HL-7731-0O8B", status: "Not in D4H" },
];

export default function BodyFontsScratchPage() {
    return (
        <div className="grid grid-cols-1 gap-x-12 gap-y-16 p-6 xl:grid-cols-2">
            {FACES.map((f) => (
                <section
                    key={f.name}
                    className={cn(f.className, "flex flex-col gap-6 border-t border-border pt-6")}
                >
                    <div>
                        <div className="text-sm font-medium">{f.name}</div>
                        <div className="text-sm text-muted-foreground">{f.note}</div>
                    </div>

                    <div className="flex flex-col gap-4">
                        <h2
                            className={cn(
                                heading.className,
                                "text-3xl leading-[1.05] font-semibold tracking-tight md:text-4xl",
                            )}
                        >
                            Find out what equipment people actually have.
                        </h2>
                        <p className="max-w-[60ch] leading-relaxed text-muted-foreground">
                            Members audit the equipment issued to them from an emailed link, with no
                            account needed. AVUT compares their answers with your D4H equipment
                            records and lines up the fixes for you to apply.
                        </p>
                        <p className="max-w-[60ch] leading-7">
                            Start from the Sessions list with <strong>New Session</strong>, giving
                            it a name, an optional team, when it runs, and optional notes. Only
                            checks in an approved session count in <em>reports</em>.
                        </p>
                    </div>

                    {/* Dense app UI: table, form field, buttons, counts. */}
                    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 text-sm">
                        <table className="w-full">
                            <thead className="text-left text-xs text-muted-foreground">
                                <tr>
                                    <th className="pb-2 font-medium">Name</th>
                                    <th className="pb-2 font-medium">Item</th>
                                    <th className="pb-2 font-medium">Serial</th>
                                    <th className="pb-2 font-medium">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ROWS.map((r) => (
                                    <tr key={r.serial} className="border-t border-border/60">
                                        <td className="py-1.5">{r.name}</td>
                                        <td className="py-1.5">{r.item}</td>
                                        <td className="py-1.5 tabular-nums">{r.serial}</td>
                                        <td className="py-1.5">{r.status}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <div className="flex flex-wrap items-end gap-3">
                            <label className="flex flex-col gap-1.5">
                                <span className="font-medium">Email Address</span>
                                <span className="flex h-9 w-56 items-center rounded-md border border-border px-3 text-muted-foreground">
                                    you@example.com
                                </span>
                            </label>
                            <span className="inline-flex h-9 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground">
                                Sign In
                            </span>
                            <span className="inline-flex h-9 items-center rounded-md border border-border px-4 font-medium">
                                Cancel
                            </span>
                        </div>
                        <div className="text-xs text-muted-foreground">
                            33 current, 4 expired, 1 not competent, 4 not assessed. Updated 14:05,
                            15 Dec 2026.
                        </div>
                    </div>
                </section>
            ))}
        </div>
    );
}
