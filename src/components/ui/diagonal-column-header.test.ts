/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { diagonalHeaderOverhang } from "./diagonal-column-header";

describe("diagonalHeaderOverhang", () => {
    it("is the header height over tan(angle)", () => {
        expect(diagonalHeaderOverhang(130)).toBeCloseTo(130 / Math.sqrt(3));
        expect(diagonalHeaderOverhang(100, 45)).toBeCloseTo(100);
    });

    it("grows as the labels lie flatter", () => {
        expect(diagonalHeaderOverhang(130, 30)).toBeGreaterThan(diagonalHeaderOverhang(130, 60));
    });
});
