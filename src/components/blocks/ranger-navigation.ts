/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { FocusEvent, KeyboardEvent, MouseEvent, useLayoutEffect, useRef } from "react";

/** What the arrow keys stop on: a cell's links, and anything else in it that takes focus. */
const STOP_SELECTOR = "a[href], button, [tabindex]";

/** The link last followed from each list, so coming back to the list focuses it. */
const lastFollowed = new Map<string, string>();

/** Whether `href` is the link last followed from the list, which focuses it when it opens again. */
export function isLastFollowed(listId: string, href: string) {
    return lastFollowed.get(listId)?.endsWith(href) ?? false;
}

/** Safari before 17.4 has no `checkVisibility`. */
function isVisible(element: HTMLElement) {
    return element.checkVisibility?.() ?? element.getClientRects().length > 0;
}

/** The row's stops, leaving out those hidden at this width. A cell's later stops count as slightly to its right. */
function stopsInRow(row: HTMLTableRowElement | undefined) {
    return Array.from(row?.cells ?? []).flatMap((cell) =>
        Array.from(cell.querySelectorAll<HTMLElement>(STOP_SELECTOR))
            .filter(isVisible)
            .map((element, index) => ({ element, column: cell.cellIndex + index / 100 })),
    );
}

/** The stop at `column`, or the nearest one in a row with nothing there. */
function nearestStop(row: HTMLTableRowElement | undefined, column: number) {
    return stopsInRow(row).sort(
        (a, b) => Math.abs(a.column - column) - Math.abs(b.column - column),
    )[0]?.element;
}

/** Where Tab lands: the stop nearest `column` in `row`, or in the first row that has any. */
function entryStop(body: HTMLTableSectionElement, row: number, column: number) {
    const inRow = nearestStop(body.rows[row], column);
    if (inRow) return inRow;
    for (const other of body.rows) {
        const stop = nearestStop(other, column);
        if (stop) return stop;
    }
}

/**
 * Arrow keys for a `Ranger` list. The whole list is one tab stop: ←/→ move between a row's links and
 * ↑/↓ between rows, keeping to the same column. Leaving the list forgets the position.
 *
 * It works on the rendered table rather than through React state, so cells hold ordinary links and
 * moving around re-renders nothing.
 *
 * @param listId Identifies the list, for returning to the link last followed from it.
 * @param onExit Called on Esc, and on ↑ from the first row. Returns whether focus went elsewhere.
 */
export function useRangerNavigation(listId: string, onExit: () => boolean) {
    const bodyRef = useRef<HTMLTableSectionElement>(null);
    // `column` is the one the user chose with ←/→, kept while ↑/↓ pass rows with no link there.
    const position = useRef({ row: 0, column: 0 });
    const keepColumn = useRef(false);

    function updateTabStop() {
        const body = bodyRef.current;
        if (!body) return;
        const current = entryStop(body, position.current.row, position.current.column);
        for (const stop of body.querySelectorAll<HTMLElement>(STOP_SELECTOR)) {
            const tabIndex = stop === current ? 0 : -1;
            if (stop.tabIndex !== tabIndex) stop.tabIndex = tabIndex;
        }
    }

    // After every render, as the rows and columns may have changed.
    useLayoutEffect(updateTabStop);

    // A layout effect, so the row is scrolled into view before a transition takes its picture.
    useLayoutEffect(() => {
        const href = lastFollowed.get(listId);
        lastFollowed.delete(listId);
        if (!href) return;
        const links = bodyRef.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [];
        Array.from(links)
            .find((link) => link.href === href && isVisible(link))
            ?.focus();
    }, [listId]);

    /** Returns whether there was anything to focus. */
    function focusRow(row: number) {
        const stop = bodyRef.current && entryStop(bodyRef.current, row, 0);
        stop?.focus();
        return !!stop;
    }

    function handleFocus(ev: FocusEvent<HTMLTableSectionElement>) {
        const row = ev.target.closest("tr");
        // Events from menus and dialogs opened in a cell bubble here too.
        if (!row || !ev.currentTarget.contains(row)) return;
        const stop = stopsInRow(row).find(({ element }) => element === ev.target);
        if (!stop) return;
        position.current = {
            row: row.sectionRowIndex,
            column: keepColumn.current ? position.current.column : stop.column,
        };
        updateTabStop();
    }

    function handleBlur(ev: FocusEvent<HTMLTableSectionElement>) {
        if (ev.currentTarget.contains(ev.relatedTarget)) return;
        position.current = { row: 0, column: 0 };
        updateTabStop();
    }

    function handleKeyDown(ev: KeyboardEvent<HTMLTableSectionElement>) {
        // Leave the browser's own shortcuts alone: cmd-← and alt-← go back.
        if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
        const target = ev.target as HTMLElement;
        const row = target.closest("tr");
        if (!row || !ev.currentTarget.contains(row)) return;

        if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
            ev.preventDefault();
            const step = ev.key === "ArrowDown" ? 1 : -1;
            const { rows } = ev.currentTarget;
            // Skip rows with nothing to stop on.
            for (let i = row.sectionRowIndex + step; rows[i]; i += step) {
                const stop = nearestStop(rows[i], position.current.column);
                if (!stop) continue;
                keepColumn.current = true;
                stop.focus();
                keepColumn.current = false;
                return;
            }
            if (step === -1) onExit();
        } else if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
            ev.preventDefault();
            const stops = stopsInRow(row);
            const index = stops.findIndex(({ element }) => element === target);
            stops[index + (ev.key === "ArrowRight" ? 1 : -1)]?.element.focus();
        } else if (ev.key === "Escape") {
            if (onExit()) ev.preventDefault();
        }
    }

    /** A click anywhere on a row follows its row link, unless it was a drag to select text. */
    function handleClick(ev: MouseEvent<HTMLTableSectionElement>) {
        const target = ev.target as HTMLElement;
        const newTab = ev.metaKey || ev.ctrlKey || ev.button === 1;
        const followed = target.closest("a");
        if (followed && ev.button === 0 && !newTab && !ev.shiftKey) {
            lastFollowed.set(listId, followed.href);
        }

        if (ev.button > 1 || target.closest("a, button, input, label")) return;
        if (window.getSelection()?.toString()) return;
        const link = target.closest("tr")?.querySelector<HTMLAnchorElement>("a[data-row-link]");
        if (!link) return;
        if (newTab) window.open(link.href, "_blank");
        else link.click();
    }

    return {
        bodyRef,
        focusRow,
        bodyHandlers: {
            onFocus: handleFocus,
            onBlur: handleBlur,
            // On the way down to the row's control: a menu's button would open on ↓ otherwise.
            onKeyDownCapture: handleKeyDown,
            onClick: handleClick,
            onAuxClick: handleClick,
        },
    };
}
