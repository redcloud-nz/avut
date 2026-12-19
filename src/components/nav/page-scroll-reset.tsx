/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";

/**
 * Back to the top of the page column (`Std.SidebarInset`) on every new path. The column stays
 * mounted across a scope's pages, so it keeps the last page's scroll position, and Next's own
 * reset scrolls the new page's top to the column's top, leaving its sheet over the navbar. Search
 * params (tabs, `?help=`, `?view=`) don't count: they change the page, not which page it is.
 * Not on the first load, which starts at the top anyway, or at a `#section` the browser has
 * already scrolled to.
 */
export function PageScrollReset() {
    const pathname = usePathname();
    const shown = useRef(pathname);
    useLayoutEffect(() => {
        if (shown.current === pathname) return;
        shown.current = pathname;
        document.querySelector('[data-slot="page-scroller"]')?.scrollTo({ top: 0 });
    }, [pathname]);
    return null;
}
