/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/** The docked help card's narrowest width and the gap either side of it (the sheet's own margin). */
export const HELP_CARD_WIDTH = 384;
export const HELP_CARD_GAP = 8;

/**
 * Whether the help card fits on the desk beside a standard page's sheet: the sidebar (or, hidden,
 * the gap left in its place), the sheet, then a gap, the card and a gap before `viewportWidth`, the
 * window's width less the page column's scrollbar.
 * `sheetWidth` is null when the page isn't a standard one, which leaves no desk beside it.
 */
export function helpCardFits({
    viewportWidth,
    sheetLeft,
    sheetWidth,
}: {
    viewportWidth: number;
    sheetLeft: number;
    sheetWidth: number | null;
}): boolean {
    if (sheetWidth === null) return false;
    return (
        sheetLeft + sheetWidth + HELP_CARD_GAP + HELP_CARD_WIDTH + HELP_CARD_GAP <= viewportWidth
    );
}
