/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Hermes master-detail layout components.
 *
 * A list pane beside a detail pane, filling what's left of `Std.SidebarInset` under the navbar.
 * Render `Hermes.Root` from the route's `layout.tsx`, with the list in `Hermes.List` and the
 * layout's `children` (the selected record, or `Hermes.Placeholder` on the index route) in
 * `Hermes.Detail`. Each pane scrolls on its own, and together they replace `Std.Page`.
 *
 * At `md` and up both panes show side by side. Below `md` only the active one does: the list
 * when nothing is selected, the detail when a record is.
 *
 * The list is a navigation surface, like the sidebar, so it sits on `bg-navbar` (white in light
 * mode). The detail pane stays on the page tint.
 *
 * Switching records crossfades the detail pane: `Hermes.Detail` wraps its children in a
 * `ViewTransition` keyed on the selected segment (see `HermesDetailTransition`). Two limits follow:
 *
 * - The record id must be the direct child segment of the layout that renders Hermes (e.g.
 *   `notes/layout.tsx` above `notes/[note_id]`). Anything deeper doesn't change the key, so those
 *   records swap without the crossfade.
 * - The transition's `name` is fixed (`hermes-detail`), and a view-transition name must be unique
 *   on screen, so there can be only one Hermes per screen.
 *
 * Suspense: `Hermes.List` has its own boundary. `Hermes.Detail` has none, and the record route
 * must not add one, neither a `loading.tsx` nor a `<Suspense>` in its `page.tsx`: a fallback
 * mounted under the new key would be what the crossfade shows. So a record page awaits its data
 * directly and exports no `instant`. Without a boundary, a record navigation keeps the old record
 * on screen until the new one is ready. The boundary for a hard load goes in the layout, around
 * all of `Hermes.Root`, with a two-pane skeleton as its fallback (`notes/layout.tsx` with
 * `HermesSkeleton`). A `not-found.tsx` beside that layout puts a missing record's message in the
 * detail pane rather than replacing the layout.
 */

import { ComponentProps, Suspense } from "react";

import { RainbowSpinner } from "@/components/ui/loading";
import { cn } from "@/lib/utils";

import { HermesDetailTransition, HermesRoot } from "./hermes-root";

const paneScroll =
    "overflow-y-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)]";

/**
 * The list pane's box: a fixed column at `md` and up, the whole row below it while nothing is
 * selected. No reserved gutter, so row borders and fills run edge to edge; a classic scrollbar
 * narrows the rows only once the list actually overflows. Shared with `HermesSkeleton`.
 */
export const hermesListPaneClassName = cn(
    "flex-1 bg-navbar max-md:group-data-[selected=true]/hermes:hidden md:flex-none md:w-80 md:border-r",
    paneScroll,
);

/** The detail pane's box: the rest of the row, hidden below `md` while nothing is selected. */
export const hermesDetailPaneClassName = cn(
    "relative min-w-0 flex-1 p-4 max-md:group-data-[selected=false]/hermes:hidden",
    paneScroll,
    "[scrollbar-gutter:stable_both-edges]",
);

function HermesList({ children, className, ...props }: ComponentProps<"nav">) {
    return (
        <nav
            data-component="HermesList"
            data-slot="list"
            className={cn(hermesListPaneClassName, className)}
            {...props}
        >
            <Suspense
                fallback={
                    <div className="flex h-full items-center justify-center p-4">
                        <RainbowSpinner />
                    </div>
                }
            >
                {children}
            </Suspense>
        </nav>
    );
}

function HermesDetail({ children, className, ...props }: ComponentProps<"main">) {
    return (
        <main
            data-component="HermesDetail"
            data-slot="detail"
            className={cn(hermesDetailPaneClassName, className)}
            {...props}
        >
            <HermesDetailTransition>{children}</HermesDetailTransition>
        </main>
    );
}

function HermesPlaceholder({ children, className, ...props }: ComponentProps<"div">) {
    return (
        <div
            data-component="HermesPlaceholder"
            className={cn(
                "hidden h-full items-center justify-center text-sm text-muted-foreground md:flex",
                className,
            )}
            {...props}
        >
            {children}
        </div>
    );
}

export const Hermes = {
    Root: HermesRoot,
    List: HermesList,
    Detail: HermesDetail,
    Placeholder: HermesPlaceholder,
};
