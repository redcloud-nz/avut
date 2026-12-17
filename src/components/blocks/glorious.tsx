/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Glorious layout components — a full-height, edge-to-edge scrolling matrix table.
 *
 * Extracted from the skill-matrix report: a fixed-layout table inside a single scroll
 * frame, with sticky column headers and per-group <tbody> sections whose sticky heading
 * releases at the section boundary. A list-shaped report passes `scroll="page"` to `Root` so
 * the page scrolls instead of the frame (see `GloriousRoot`).
 */

"use client";

import { ChevronDownIcon } from "lucide-react";
import { ComponentProps, createContext, ReactNode, use, useState } from "react";

import { Saratoga, type SaratogaBreadcrumb } from "@/components/blocks/saratoga";
import { cn } from "@/lib/utils";

type GloriousScroll = "frame" | "page";

const GloriousScrollContext = createContext<GloriousScroll>("frame");

/**
 * `scroll` says what scrolls:
 *
 * - `"frame"` (default): the report fills the page and only `ScrollFrame` scrolls, both ways.
 *   For a wide grid like the skill matrix.
 * - `"page"`: the root is the page's scroller, both ways, and the content is held to the width
 *   of a Saratoga page; `ScrollFrame` is a plain bordered box that grows with the table. Sticky
 *   header rows pin to the top of the page and a sticky first column to its left edge. A table
 *   wider than the page runs off to the right: give its `ScrollFrame` `w-max min-w-full`.
 */
function GloriousRoot({
    children,
    className,
    scroll = "frame",
    ...props
}: ComponentProps<"main"> & { scroll?: GloriousScroll }) {
    return (
        <GloriousScrollContext value={scroll}>
            <main
                data-component="GloriousRoot"
                data-scroll={scroll}
                className={cn(
                    "relative flex min-h-0 min-w-0 flex-1 flex-col",
                    scroll === "frame"
                        ? "gap-3 p-4"
                        : "overflow-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)] [scrollbar-gutter:stable]",
                    className,
                )}
                {...props}
            >
                {/* The padding is on the wrapper, not the scroller: sticky cells pin inside
                    the scroller's padding, which would leave a strip above or beside them. */}
                {scroll === "frame" ? (
                    children
                ) : (
                    <div className="mx-auto flex w-full max-w-[calc(var(--container-5xl)+--spacing(8))] flex-col gap-3 px-2 py-4 md:px-4">
                        {children}
                    </div>
                )}
            </main>
        </GloriousScrollContext>
    );
}

/**
 * Grid header, laid out like the shadcn `CardHeader`: title and subtitle stack in
 * column 1 (each pins itself there, so a trail before the title can't push it into column 2
 * when there are no actions), `GloriousActions` pins to column 2 spanning both rows so it stays beside
 * the title at every width instead of wrapping. Title/Subtitle/Actions must be direct
 * children (no wrapper element) for the grid placement to work.
 */
function GloriousHeader({ children, className, ...props }: ComponentProps<"header">) {
    return (
        <header
            data-component="GloriousHeader"
            className={cn(
                "grid auto-rows-min grid-cols-[1fr_auto] items-start gap-x-2 gap-y-1",
                className,
            )}
            {...props}
        >
            {children}
        </header>
    );
}

/**
 * The page's breadcrumb trail (ancestors only), the same component as `Saratoga.Breadcrumbs`.
 * Place it inside `Glorious.Header`, before `Glorious.Title`: it takes the first row of the
 * title column, beside `Glorious.Actions`.
 */
function GloriousBreadcrumbs({
    items,
    className,
}: {
    items: SaratogaBreadcrumb[];
    className?: string;
}) {
    return <Saratoga.Breadcrumbs items={items} className={cn("col-start-1", className)} />;
}

function GloriousTitle({ children, className, ...props }: ComponentProps<"h1">) {
    return (
        <h1
            data-component="GloriousTitle"
            className={cn(
                "col-start-1 font-heading text-2xl font-semibold tracking-tight",
                className,
            )}
            {...props}
        >
            {children}
        </h1>
    );
}

// A header slot rather than a paragraph: reports pass block children (stacked <div>
// lines, responsive <br>), so this must not be a <p> — a <div> inside <p> is invalid
// markup and desyncs SSR/hydration.
function GloriousSubtitle({ children, className, ...props }: ComponentProps<"div">) {
    return (
        <div
            data-component="GloriousSubtitle"
            className={cn("col-start-1 text-sm text-muted-foreground", className)}
            {...props}
        >
            {children}
        </div>
    );
}

function GloriousActions({ children, className, ...props }: ComponentProps<"div">) {
    return (
        <div
            data-component="GloriousActions"
            className={cn(
                "col-start-2 row-span-2 row-start-1 flex items-center gap-2 self-start justify-self-end",
                className,
            )}
            {...props}
        >
            {children}
        </div>
    );
}

function GloriousScrollFrame({ children, className, ...props }: ComponentProps<"div">) {
    const scroll = use(GloriousScrollContext);
    return (
        <div
            data-component="GloriousScrollFrame"
            className={cn(
                "min-w-0 rounded-md border bg-card",
                // In page mode `overflow-clip` rounds the corners without making the frame a
                // scroll container, so the sticky header rows still pin to the page.
                scroll === "frame"
                    ? "min-h-0 flex-1 overflow-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)]"
                    : "overflow-clip",
                className,
            )}
            {...props}
        >
            {children}
        </div>
    );
}

function GloriousTable({ children, className, ...props }: ComponentProps<"table">) {
    return (
        <table
            data-component="GloriousTable"
            className={cn("table-fixed border-separate border-spacing-0 text-sm", className)}
            {...props}
        >
            {children}
        </table>
    );
}

function GloriousTableHeader({ children, className, ...props }: ComponentProps<"tr">) {
    return (
        <thead data-component="GloriousTableHeader">
            <tr className={className} {...props}>
                {children}
            </tr>
        </thead>
    );
}

/**
 * One <tbody> per group. The heading row sticks below the column header while scrolling
 * and releases when the <tbody> scrolls past. Holds its own collapsed state.
 *
 * `headerOffset` is the height (px) of the sticky column header the heading pins beneath.
 * `colSpan` must cover every column so the heading row spans the full table width.
 */
function GloriousGroupSection({
    label,
    headerOffset,
    colSpan,
    defaultCollapsed = false,
    children,
}: {
    label: ReactNode;
    headerOffset: number;
    colSpan: number;
    defaultCollapsed?: boolean;
    children: ReactNode;
}) {
    const [collapsed, setCollapsed] = useState(defaultCollapsed);

    return (
        <tbody data-component="GloriousGroupSection">
            <tr>
                <th
                    colSpan={colSpan}
                    style={{ top: headerOffset }}
                    className="sticky z-20 bg-table-group p-0 text-left"
                >
                    {/* Full-width wrapper carries the divider — a border on the sticky <th>
                        itself paints unreliably once it's stuck. The button stays narrow so
                        it has room to stick horizontally. */}
                    <div className="border-b">
                        <button
                            type="button"
                            onClick={() => setCollapsed((value) => !value)}
                            aria-expanded={!collapsed}
                            className="sticky left-0 z-10 flex w-fit items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
                        >
                            <ChevronDownIcon
                                className={cn(
                                    "size-3.5 transition-transform",
                                    collapsed && "-rotate-90",
                                )}
                            />
                            {label}
                        </button>
                    </div>
                </th>
            </tr>
            {!collapsed && children}
        </tbody>
    );
}

export const Glorious = {
    Root: GloriousRoot,
    Header: GloriousHeader,
    Breadcrumbs: GloriousBreadcrumbs,
    Title: GloriousTitle,
    Subtitle: GloriousSubtitle,
    Actions: GloriousActions,
    ScrollFrame: GloriousScrollFrame,
    Table: GloriousTable,
    TableHeader: GloriousTableHeader,
    GroupSection: GloriousGroupSection,
};
