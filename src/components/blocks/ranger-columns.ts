/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { useSyncExternalStore } from "react";

const CHANGE_EVENT = "ranger-columns";

function subscribe(onChange: () => void) {
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
        window.removeEventListener(CHANGE_EVENT, onChange);
        window.removeEventListener("storage", onChange);
    };
}

function parseChoices(stored: string | null): Record<string, boolean> {
    try {
        const parsed: unknown = JSON.parse(stored ?? "{}");
        return typeof parsed === "object" && parsed !== null
            ? (parsed as Record<string, boolean>)
            : {};
    } catch {
        return {};
    }
}

/** The columns the user has shown or hidden in a `Ranger` list, remembered in this browser. */
export function useRangerColumnChoices(listId: string) {
    const key = `ranger-columns:${listId}`;
    const stored = useSyncExternalStore(
        subscribe,
        () => window.localStorage.getItem(key),
        () => null,
    );
    const choices = parseChoices(stored);

    function setChoice(columnId: string, shown: boolean) {
        window.localStorage.setItem(key, JSON.stringify({ ...choices, [columnId]: shown }));
        window.dispatchEvent(new Event(CHANGE_EVENT));
    }

    return [choices, setChoice] as const;
}
