/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useEffect, useState } from "react";

/**
 * The width of the page column's scrollbar gutter (`Std.SidebarInset`, which reserves it on every
 * page), in px: what something fixed against the window's right edge has to keep clear of. 0 with
 * overlay scrollbars, and before mount.
 */
export function pageScrollbarWidth(): number {
    const scroller = document.querySelector<HTMLElement>('[data-slot="page-scroller"]');
    return scroller ? scroller.offsetWidth - scroller.clientWidth : 0;
}

/** `pageScrollbarWidth()`, kept current as the window resizes (zoom changes it). */
export function usePageScrollbarWidth(): number {
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const update = () => setWidth(pageScrollbarWidth());
        update();
        window.addEventListener("resize", update);
        return () => window.removeEventListener("resize", update);
    }, []);
    return width;
}
