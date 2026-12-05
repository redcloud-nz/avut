/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useLayoutEffect, useReducer, useRef } from "react";

/**
 * A number that changes each time the page is shown again. With cacheComponents, Next keeps a page
 * the user navigated away from mounted in a hidden `<Activity>` and shows the same instance on
 * return, so a form seeded from the cache would still show what it held when they left. Read the
 * query in the component that calls this, and pass the number as the form's `key`: the form then
 * remounts, before paint, from what's cached now.
 *
 * It changes on the return, not as the page is hidden: the cache can change in between.
 */
export function useVisitKey(): number {
    const [visit, nextVisit] = useReducer((count: number) => count + 1, 0);
    const wasHidden = useRef(false);

    useLayoutEffect(() => {
        if (wasHidden.current) nextVisit();
        wasHidden.current = false;
        return () => {
            wasHidden.current = true;
        };
    }, []);

    return visit;
}
