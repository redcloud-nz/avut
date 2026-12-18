/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import Image from "next/image";
import type { CSSProperties } from "react";

import { useSidebar } from "@/components/ui/sidebar";
import { usePageScrollbarWidth } from "@/hooks/use-page-scrollbar-width";
import { cn } from "@/lib/utils";

/**
 * Artie on the desk beside a standard page's sheet, pointing at it. Shown when the desk
 * has at least 10rem spare, sized to it up to 16rem. Placed like the docked help card (which
 * covers him): past the sidebar, or the gap left when it's hidden, then the sheet.
 */
export function DeskMascot() {
    const { state } = useSidebar();
    const expanded = state === "expanded";
    const scrollbarWidth = usePageScrollbarWidth();

    return (
        <div
            aria-hidden
            // Clear of the page column's scrollbar, at the window's right edge.
            style={{ "--page-scrollbar": `${scrollbarWidth}px` } as CSSProperties}
            className={cn(
                "pointer-events-none fixed bottom-2 z-0 hidden md:group-has-[[data-sheet=standard]]/inset:block",
                "transition-[left] duration-200 ease-linear",
                expanded
                    ? "left-[calc(var(--sidebar-width)+var(--sheet-width)+0.5rem)] w-[min(16rem,100vw-var(--sidebar-width)-var(--sheet-width)-1rem-var(--page-scrollbar))] max-[1498px]:hidden!"
                    : "left-[calc(var(--sheet-width)+1rem)] w-[min(16rem,100vw-var(--sheet-width)-1.5rem-var(--page-scrollbar))] max-[1250px]:hidden!",
            )}
        >
            <Image
                src="/mascot/artie-pointing.png"
                alt=""
                width={490}
                height={710}
                className="h-auto w-full select-none"
            />
        </div>
    );
}
