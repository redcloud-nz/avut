/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { ReactNode, ViewTransition } from "react";

/** Transition types a link tags its navigation with: deeper into the record hierarchy, or back up. */
export const DRILL_DOWN = ["drill-down"];
export const DRILL_UP = ["drill-up"];

const directions = { "drill-down": "drill-down", "drill-up": "drill-up", default: "none" };

/**
 * Wrap a page's outermost element (in its `page.tsx`, not a layout, which persists across
 * navigations; and outside `Std.ScrollContainer`, since enter/exit only fire when no DOM element
 * between here and the changed segment mounts with it) so
 * it slides out and in when a navigation is tagged `DRILL_DOWN` or `DRILL_UP`. Untagged
 * navigations, browser back included, swap instantly as before.
 */
export function DrilldownTransition({ children }: { children: ReactNode }) {
    return (
        <ViewTransition enter={directions} exit={directions} default="none">
            {children}
        </ViewTransition>
    );
}

/** A shared element between a list row and its detail page: same `name` on both ends morphs. */
export function SharedName({ name, children }: { name: string; children: ReactNode }) {
    return (
        <ViewTransition name={name} share="morph" default="none">
            <span className="inline-block max-w-full truncate align-bottom">{children}</span>
        </ViewTransition>
    );
}
