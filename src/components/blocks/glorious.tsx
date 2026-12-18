/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Glorious — wide matrix tables on a standard page.
 *
 * Extracted from the skill-matrix report: a fixed-layout table with sticky column headers and
 * per-group <tbody> sections whose sticky heading releases at the section boundary. The page
 * itself is an ordinary Saratoga page; a matrix goes in a `Preview`, which shows it live when it fits
 * and otherwise shows its corner and opens it full screen to scroll both ways.
 */

"use client";

import { ChevronDownIcon, Maximize2Icon } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { ComponentProps, ReactNode, useLayoutEffect, useRef, useState } from "react";

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * A matrix on the page. When it's narrow enough for the page (its width plus `rightInset`) it shows
 * live and whole, however tall, and its sticky header pins as the page scrolls. Otherwise the box
 * shows its top-left corner, inert and faded at the right and bottom
 * edges, with a button over it that opens the matrix full screen (`?view=full`, pushed on open and
 * replaced on close, so Back closes it). Full screen, the matrix scrolls both ways and its sticky
 * header row and first column pin to the dialog's scroller.
 *
 * `children` is the table. It renders in one place at a time, so its popovers and ids don't
 * double up. `rightInset` is extra room (px) after the table, for a diagonal header leaning out
 * past its last column (`diagonalHeaderOverhang`).
 */
function GloriousPreview({
    title,
    description,
    rightInset = 0,
    children,
}: {
    title: ReactNode;
    description?: ReactNode;
    rightInset?: number;
    children: ReactNode;
}) {
    const [view, setView] = useQueryState("view", parseAsStringLiteral(["full"] as const));
    const open = view === "full";

    // Measured before paint, so on a client navigation a matrix that fits never flashes the
    // preview (a server render shows it until hydration). Measured against the
    // box's container, since the box itself shrinks to the table when it fits. While the dialog is
    // open the box is empty, so keep the last answer.
    const boxRef = useRef<HTMLDivElement>(null);
    const tableRef = useRef<HTMLDivElement>(null);
    const [fits, setFits] = useState(false);
    useLayoutEffect(() => {
        const container = boxRef.current?.parentElement;
        const table = tableRef.current;
        if (open || !container || !table) return;
        const measure = () => {
            const style = getComputedStyle(container);
            const available =
                container.clientWidth -
                parseFloat(style.paddingLeft) -
                parseFloat(style.paddingRight) -
                2; // the box's border
            setFits(table.offsetWidth + rightInset <= available);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(container);
        observer.observe(table);
        return () => observer.disconnect();
    }, [open, rightInset]);

    return (
        <>
            <div
                ref={boxRef}
                data-component="GloriousPreview"
                data-fits={fits || undefined}
                className={cn(
                    "relative rounded-md border bg-card",
                    fits ? "w-fit max-w-full" : "max-h-125 overflow-hidden",
                )}
                // Hugging the table, the box keeps room for the overhang.
                style={fits ? { paddingRight: rightInset } : undefined}
            >
                {/* `isolate` keeps the table's sticky z-indexes below the fades and the button. */}
                <div ref={tableRef} inert={!fits} className="isolate w-max">
                    {open ? null : children}
                </div>
                {!fits && (
                    <>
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
                    </>
                )}
            </div>
            <Dialog
                open={open}
                onOpenChange={(next) => {
                    if (!next) setView(null, { history: "replace" });
                }}
            >
                <DialogContent
                    className="sm:h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)] sm:max-w-none"
                    // A cell's popover renders outside the dialog's React tree (the report's
                    // popover provider), so a click in it would count as outside and close this.
                    onPointerDownOutside={(event) => {
                        if (
                            event.target instanceof Element &&
                            event.target.closest("[data-radix-popper-content-wrapper]")
                        )
                            event.preventDefault();
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>{title}</DialogTitle>
                        {description && <DialogDescription>{description}</DialogDescription>}
                    </DialogHeader>
                    <div className="min-h-0 flex-1 overflow-auto border-t [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)]">
                        <div className="w-max" style={{ paddingRight: rightInset }}>
                            {children}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </>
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
    Preview: GloriousPreview,
    Table: GloriousTable,
    TableHeader: GloriousTableHeader,
    GroupSection: GloriousGroupSection,
};
