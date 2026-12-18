/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Std page shell components.
 *
 * The outer shell for a page within a sidebar layout: the page column beside the sidebar
 * (rendered by each scope root's `ScopeShell`, with `AppNavbar` above it), the standard page inside
 * it, and nav-list index pages. Breadcrumb trails live in the page itself, not here.
 */

import { ComponentProps, ReactNode, Suspense } from "react";

import { DeskMascot } from "@/components/desk-mascot";
import { GlyphPage } from "@/components/glyph-page";
import { PageScrollReset } from "@/components/nav/page-scroll-reset";
import { PageBackground, pageBackgroundAttributes } from "@/components/page-background";
import { PageLoadingSpinner, RainbowSpinner } from "@/components/ui/loading";
import { cn } from "@/lib/utils";

/**
 * The page column beside the sidebar, rendered once per scope by `ScopeShell`
 * (`components/nav/scope-shell.tsx`). `navbar` renders above the page's `<Suspense>`, so it
 * stays up while the page loads.
 */
function SidebarInset({ children, navbar }: { children: ReactNode; navbar?: ReactNode }) {
    return (
        // The page column is what scrolls, so the sheet moves over the sticky navbar. A standard
        // page says so with `data-sheet="standard"` (`Std.Page`), read here with
        // `:has()`. A page without it (Hermes) is full height and scrolls inside itself, so the
        // column keeps the sheet fixed for it.
        <div
            data-component="StdSidebarInset"
            data-slot="page-scroller"
            className={cn(
                "group/inset flex w-full min-w-0 h-[calc(100svh-var(--impersonation-h))] flex-1 flex-col bg-navbar",
                // With the sidebar hidden, a gap on the left to match the sheet's right one, on
                // the sidebar's curve (`ui/sidebar.tsx`). `peer` is the `<Sidebar>` beside it.
                "transition-[padding] duration-200 ease-linear md:peer-data-[state=collapsed]:pl-2",
                // Always a scroller with a reserved gutter, so nothing shifts between pages that
                // overflow and pages that don't. A full-height page never overflows it (its sheet
                // is `min-h-0`), but keeps the same gutter.
                "overflow-y-auto [scrollbar-color:var(--scrollbar-thumb)_var(--scrollbar-track)] [scrollbar-gutter:stable]",
            )}
        >
            {navbar}
            {/* `usePathname()` suspends while prerendering routes with unknown params. */}
            <Suspense fallback={null}>
                <PageScrollReset />
            </Suspense>
            {/* The page is a sheet on the frame: the sidebar and navbar are one grey surface, and
                the page sits in it with a rounded top-left corner, so tone separates them rather
                than a line that has to meet up. `isolate` makes it the stacking context the page
                background sits at the bottom of. */}
            <div
                data-slot="page-sheet"
                {...pageBackgroundAttributes}
                className={cn(
                    "relative isolate z-10 flex min-h-0 flex-1 flex-col overflow-hidden border-t bg-page md:mr-2 md:mb-2 md:rounded-xl md:border md:shadow-md",
                    // Scrolling with the column: grow with the page (min-height auto), clip
                    // without becoming a scroller.
                    "has-[[data-sheet=standard]]:min-h-auto has-[[data-sheet=standard]]:overflow-clip",
                    // `--sheet-width` wide (`globals.css`), against the sidebar; the
                    // spare desk is on the right.
                    "md:has-[[data-sheet=standard]]:w-[min(100%_-_0.5rem,var(--sheet-width))]",
                )}
            >
                <PageBackground />
                <Suspense fallback={<PageLoadingSpinner />}>{children}</Suspense>
            </div>
            <DeskMascot />
        </div>
    );
}

/**
 * A standard page, rendered by `page.tsx` around its content: the page's `<main>`, padded, with a
 * spinner while it suspends. It marks the page `data-sheet="standard"`, which gives the sheet its
 * `--sheet-width` and lets the page column scroll it (`SidebarInset`).
 */
function Page({ children, className, ...props }: ComponentProps<"main">) {
    return (
        <Suspense
            fallback={
                <main
                    className={cn(
                        "flex items-center justify-center flex-1 px-2 py-4 md:px-4",
                        className,
                    )}
                    data-slot="std-page"
                    data-sheet="standard"
                    {...props}
                >
                    <RainbowSpinner />
                </main>
            }
        >
            <main
                className={cn("relative flex-1 px-2 py-4 md:px-4", className)}
                data-slot="std-page"
                data-sheet="standard"
                {...props}
            >
                {children}
            </main>
        </Suspense>
    );
}

/**
 * A nav-list page: `title` above a list of links. No trail and no logo: the sidebar carries the
 * logo and is the way back up.
 */
function IndexPage({
    children,
    className,
    title,
    ...props
}: ComponentProps<"div"> & { title: string }) {
    return (
        <div
            data-slot="std-index-page"
            className={cn("w-full sm:w-lg sm:mx-auto", className)}
            {...props}
        >
            {/* Index pages are low-traffic, so they show the glyph background. */}
            <GlyphPage />
            {/* Sized to its content so the glyph halo hugs the title. */}
            <h1 className="glyph-halo mx-auto my-4 w-fit scroll-m-20 font-heading text-3xl font-semibold tracking-tight">
                {title}
            </h1>
            {children}
        </div>
    );
}

export const Std = {
    SidebarInset,
    Page,
    IndexPage,
};
