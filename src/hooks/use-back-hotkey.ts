/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";

import { useHotkey } from "@tanstack/react-hotkeys";

import { DRILL_UP } from "@/components/drilldown-transition";

/**
 * Esc goes back up to the list a record was opened from. Radix closes a dialog or menu first and
 * marks the event handled, so `preventDefault` stays off here: the library would set it before the
 * callback could check.
 */
export function useBackHotkey(href: Route, listName: string) {
    const router = useRouter();

    useHotkey(
        "Escape",
        (ev) => {
            if (!ev.defaultPrevented) router.push(href, { transitionTypes: DRILL_UP });
        },
        {
            preventDefault: false,
            ignoreInputs: true,
            meta: { name: `Back to ${listName}`, category: "Page" },
        },
    );
}
