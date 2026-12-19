/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { HELP_CARD_GAP, HELP_CARD_WIDTH, helpCardFits } from "./help-card-dock";

const SHEET = 1058; // --sheet-width: max-w-5xl + 2rem + 2px
const SIDEBAR = 256;

describe("helpCardFits", () => {
    const needed = SIDEBAR + SHEET + HELP_CARD_GAP + HELP_CARD_WIDTH + HELP_CARD_GAP;

    it("docks when the card and its gaps fit beside the sheet", () => {
        expect(helpCardFits({ viewportWidth: needed, sheetLeft: SIDEBAR, sheetWidth: SHEET })).toBe(
            true,
        );
    });

    it("overlays when the window is a pixel short", () => {
        expect(
            helpCardFits({ viewportWidth: needed - 1, sheetLeft: SIDEBAR, sheetWidth: SHEET }),
        ).toBe(false);
    });

    it("docks on a narrower window once the sidebar is hidden", () => {
        expect(
            helpCardFits({ viewportWidth: 1500, sheetLeft: HELP_CARD_GAP, sheetWidth: SHEET }),
        ).toBe(true);
        expect(helpCardFits({ viewportWidth: 1500, sheetLeft: SIDEBAR, sheetWidth: SHEET })).toBe(
            false,
        );
    });

    it("never docks beside a page that isn't standard", () => {
        expect(helpCardFits({ viewportWidth: 4000, sheetLeft: SIDEBAR, sheetWidth: null })).toBe(
            false,
        );
    });
});
