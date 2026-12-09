/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import type { I3AuditHeldItem, I3AuditTemplate } from "@/lib/i3-audit-types";
import { OTHER_VARIANT } from "@/lib/i3-audit-types";
import type { I3AuditHeldAnswerData, I3AuditMissingAnswerData } from "@/lib/schemas/i3-audit";

import {
    answerErrors,
    clearHiddenFields,
    EMPTY_HELD_ANSWER,
    EMPTY_MISSING_ANSWER,
    EMPTY_PROPOSAL_ANSWER,
    holds,
    needReason,
    needSize,
    NO_SIZE,
    proposalErrors,
    SAME_SIZE_OTHER,
    visibleFields,
    wantsOne,
} from "./i3-audit-validate";

const harness: I3AuditTemplate = {
    id: "harness",
    category: "Rope",
    name: "Harness",
    variants: [
        { id: "avao", label: "Petzl Avao Bod", size: null },
        { id: "falcon", label: "Petzl Falcon", size: null },
    ],
    requireSN: true,
    sizeOptions: ["0", "1", "2"],
};

const heldNoSerial: I3AuditHeldItem = {
    id: "h1",
    templateId: "harness",
    description: "Petzl Avao Bod",
    serial: null,
    variantId: "avao",
    problems: ["serial"],
};

const heldComplete: I3AuditHeldItem = { ...heldNoSerial, serial: "X1", problems: [] };

describe("proposalErrors", () => {
    const fit = (id: string) => ({ id, label: id, sizes: [{ size: "M" }, { size: "L" }] });
    const twoFits = {
        id: "s",
        name: "Soft shell",
        description: "",
        fits: [fit("mens"), fit("ladies")],
    };
    const oneFit = { ...twoFits, fits: [fit("unisex")] };
    const yes = { ...EMPTY_PROPOSAL_ANSWER, interest: "yes" as const };

    it("asks whether they'd use one, and nothing more unless they would", () => {
        expect(Object.keys(proposalErrors(EMPTY_PROPOSAL_ANSWER, twoFits))).toEqual(["interest"]);
        const unsure = { ...EMPTY_PROPOSAL_ANSWER, interest: "unsure" as const };
        expect(proposalErrors(unsure, twoFits)).toEqual({});
    });

    it("asks a Yes for the fit when there's a choice, then a size", () => {
        expect(Object.keys(proposalErrors(yes, twoFits))).toEqual(["fit"]);
        expect(Object.keys(proposalErrors({ ...yes, fit: "ladies" }, twoFits))).toEqual(["size"]);
        expect(proposalErrors({ ...yes, fit: "ladies", size: "M" }, twoFits)).toEqual({});
    });

    it("skips the fit when there's only one", () => {
        expect(Object.keys(proposalErrors(yes, oneFit))).toEqual(["size"]);
    });
});

describe("the checklist answer", () => {
    const sized: I3AuditTemplate = {
        ...harness,
        variants: [
            { id: "avao", label: "Petzl Avao Bod", size: "2" },
            { id: "falcon", label: "Petzl Falcon", size: null },
        ],
        sizeOptions: ["2"],
    };
    const heldRow = (answer: Partial<I3AuditHeldAnswerData>, held = heldComplete) => ({
        kind: "held" as const,
        held,
        answer: { ...EMPTY_HELD_ANSWER, ...answer },
    });
    const missingRow = (answer: Partial<I3AuditMissingAnswerData>) => ({
        kind: "missing" as const,
        answer: { ...EMPTY_MISSING_ANSWER, ...answer },
    });

    describe("answerErrors on a held row", () => {
        it("asks Correct or not first, and nothing more of Correct with a complete record", () => {
            expect(answerErrors(heldRow({}), harness)).toEqual({
                check: "Please answer this one.",
            });
            expect(answerErrors(heldRow({ check: "correct" }), harness)).toEqual({});
        });

        it("asks a Correct row what its record lacks", () => {
            const row = heldRow(
                { check: "correct" },
                { ...heldNoSerial, problems: ["serial", "variant"] },
            );
            expect(Object.keys(answerErrors(row, harness)).sort()).toEqual(["serial", "variantId"]);
        });

        it("asks what's not right, then each issue's own fields", () => {
            expect(answerErrors(heldRow({ check: "not-right" }), harness)).toEqual({
                issues: "Please say what's not right.",
            });
            const all = heldRow({ check: "not-right", issues: ["details", "serial", "replace"] });
            expect(Object.keys(answerErrors(all, harness)).sort()).toEqual([
                "sameSize",
                "serial",
                "variantId",
            ]);
            const different = heldRow({ check: "not-right", issues: ["replace"], sameSize: false });
            expect(answerErrors(different, harness)).toEqual({
                size: "Please give your size.",
            });
        });

        it("refuses a different serial or model left at what D4H records", () => {
            const same = "That's the same as our records. Change it, or untick this.";
            const unchanged = heldRow({
                check: "not-right",
                issues: ["details", "serial"],
                serial: " X1 ",
                variantId: "avao",
            });
            expect(answerErrors(unchanged, harness)).toEqual({ serial: same, variantId: same });
            const changed = heldRow({
                check: "not-right",
                issues: ["details", "serial"],
                serial: "X2",
                variantId: "falcon",
            });
            expect(answerErrors(changed, harness)).toEqual({});
        });

        it("asks I don't have it whether they need one, then a size", () => {
            const notHeld = heldRow({ check: "not-right", issues: ["not-held"] }, heldNoSerial);
            expect(answerErrors(notHeld, harness, "officer")).toEqual({
                need: "Do they need one?",
            });
            const needs = { ...notHeld, answer: { ...notHeld.answer, need: true } };
            expect(answerErrors(needs, harness)).toEqual({ size: "Please give your size." });
            const doesnt = { ...notHeld, answer: { ...notHeld.answer, need: false } };
            expect(answerErrors(doesnt, harness)).toEqual({});
        });

        it("asks no size of a template with no variants", () => {
            const whistle = { ...harness, variants: [], sizeOptions: [], requireSN: false };
            const needs = heldRow({ check: "not-right", issues: ["not-held"], need: true });
            expect(visibleFields(needs, whistle).has("size")).toBe(false);
            expect(answerErrors(needs, whistle)).toEqual({});
            const replace = heldRow({ check: "not-right", issues: ["replace"] });
            expect(visibleFields(replace, whistle).has("sameSize")).toBe(false);
            expect(answerErrors(replace, whistle)).toEqual({});
            expect(needSize(replace, whistle)).toBe(NO_SIZE);
            const missing = missingRow({ has: "no", need: true, size: "L" });
            expect(visibleFields(missing, whistle).has("size")).toBe(false);
            expect(needSize(missing, whistle)).toBe(NO_SIZE);
        });

        it("asks an optional size of variants with no sizes recorded", () => {
            const respirator = { ...harness, sizeOptions: [] };
            const needs = heldRow({ check: "not-right", issues: ["not-held"], need: true });
            expect(visibleFields(needs, respirator).has("size")).toBe(true);
            expect(answerErrors(needs, respirator)).toEqual({});
        });

        it("doesn't offer a different model without variants", () => {
            const lamp = { ...harness, variants: [], requireSN: false };
            const row = heldRow({ check: "not-right", issues: ["details"] });
            expect(answerErrors(row, lamp)).toEqual({
                issues: "Please say what's not right.",
            });
            expect(visibleFields(row, lamp).has("variantId")).toBe(false);
        });
    });

    describe("answerErrors on a missing row", () => {
        it("asks I have one for its variant and serial", () => {
            expect(answerErrors(missingRow({}), harness)).toEqual({
                has: "Please answer this one.",
            });
            const yes = missingRow({ has: "yes" });
            expect(Object.keys(answerErrors(yes, harness)).sort()).toEqual(["serial", "variantId"]);
        });

        it("asks I don't have one whether they need one, then a size", () => {
            expect(Object.keys(answerErrors(missingRow({ has: "no" }), harness))).toEqual(["need"]);
            const needs = missingRow({ has: "no", need: true });
            expect(Object.keys(answerErrors(needs, harness))).toEqual(["size"]);
            const optionalSize = { ...harness, sizeOptions: [] };
            expect(answerErrors(needs, optionalSize)).toEqual({});
        });

        it("asks nothing more of Not sure", () => {
            const unsure = missingRow({ has: "unsure" });
            expect(answerErrors(unsure, harness)).toEqual({});
            expect([...visibleFields(unsure, harness)]).toEqual(["has"]);
        });
    });

    describe("holds", () => {
        it("reads a held row's check and issues, and a missing row's has", () => {
            expect(holds(heldRow({}), harness)).toBeNull();
            expect(holds(heldRow({ check: "correct" }), harness)).toBe("yes");
            expect(holds(heldRow({ check: "not-right", issues: ["serial"] }), harness)).toBe("yes");
            expect(holds(heldRow({ check: "not-right", issues: ["not-held"] }), harness)).toBe(
                "no",
            );
            // A stale issue on a Correct row is hidden.
            expect(holds(heldRow({ check: "correct", issues: ["not-held"] }), harness)).toBe("yes");
            expect(holds(missingRow({ has: "unsure" }), harness)).toBe("unsure");
            expect(holds(missingRow({}), harness)).toBeNull();
        });
    });

    describe("wantsOne and needReason", () => {
        it("is a replacement, or a need after not having one", () => {
            const replace = heldRow({ check: "not-right", issues: ["replace"] });
            expect(wantsOne(replace, harness)).toBe(true);
            expect(needReason(replace, harness)).toBe("Replacement");

            const notHeld = heldRow({ check: "not-right", issues: ["not-held"], need: true });
            expect(wantsOne(notHeld, harness)).toBe(true);
            expect(needReason(notHeld, harness)).toBe("Has none");
            const noNeed = heldRow({ check: "not-right", issues: ["not-held"], need: false });
            expect(wantsOne(noNeed, harness)).toBe(false);

            expect(needReason(missingRow({ has: "no", need: true }), harness)).toBe("Has none");
            expect(wantsOne(missingRow({ has: "no", need: false }), harness)).toBe(false);
        });

        it("ignores hidden fields", () => {
            const staleIssue = heldRow({ check: "correct", issues: ["replace"] });
            expect(wantsOne(staleIssue, harness)).toBe(false);
            expect(wantsOne(missingRow({ has: "yes", need: true }), harness)).toBe(false);
            expect(needReason(heldRow({ check: "correct" }), harness)).toBeNull();
        });

        it("asks nothing of an optional item they don't have", () => {
            const key = { ...harness, optional: true };
            expect(wantsOne(missingRow({ has: "no", need: true }), key)).toBe(false);
        });
    });

    describe("needSize", () => {
        const replaceSame = {
            check: "not-right" as const,
            issues: ["replace" as const],
            sameSize: true,
        };

        it("is the answered variant's size when the variant was asked", () => {
            const row = heldRow({
                ...replaceSame,
                issues: ["details", "replace"],
                variantId: "avao",
            });
            expect(needSize(row, sized)).toBe("2");
        });

        it("is Same as the answered variant when it has no size", () => {
            const row = heldRow({
                ...replaceSame,
                issues: ["details", "replace"],
                variantId: "falcon",
            });
            expect(needSize(row, sized)).toBe("Same as Petzl Falcon");
        });

        it("is Same size (see notes) when the answered variant is Other", () => {
            const row = heldRow({
                ...replaceSame,
                issues: ["details", "replace"],
                variantId: OTHER_VARIANT,
            });
            expect(needSize(row, sized)).toBe(SAME_SIZE_OTHER);
        });

        it("is the held item's snapshot variant's size when no variant was asked", () => {
            expect(needSize(heldRow(replaceSame), sized)).toBe("2");
        });

        it("is Same as the held description with no size to read", () => {
            const noSize = { ...heldComplete, variantId: "falcon", description: "Falcon 2019" };
            expect(needSize(heldRow(replaceSame, noSize), sized)).toBe("Same as Falcon 2019");
            // A hidden pre-filled variant (no details issue) isn't read.
            const stale = heldRow({ ...replaceSame, variantId: "avao" }, noSize);
            expect(needSize(stale, sized)).toBe("Same as Falcon 2019");
        });

        it("reads the typed size for a different size, or NO_SIZE when blank", () => {
            const different = { ...replaceSame, sameSize: false };
            expect(needSize(heldRow({ ...different, size: " 3 " }), sized)).toBe("3");
            expect(needSize(heldRow(different), sized)).toBe(NO_SIZE);
            const unanswered = heldRow({ ...replaceSame, sameSize: null, size: "3" });
            expect(needSize(unanswered, sized)).toBe(NO_SIZE);
        });

        it("reads a missing row's size, never a same size", () => {
            expect(needSize(missingRow({ has: "no", need: true, size: "1" }), sized)).toBe("1");
            expect(needSize(missingRow({ has: "no", need: true }), sized)).toBe(NO_SIZE);
        });

        it("is null when nothing is needed", () => {
            expect(needSize(heldRow({ check: "correct" }), sized)).toBeNull();
        });
    });

    describe("clearHiddenFields", () => {
        it("drops a pre-filled serial from an un-ticked issue, and a size after same size", () => {
            const row = heldRow({
                check: "not-right",
                issues: ["replace"],
                serial: "X9",
                variantId: "falcon",
                sameSize: true,
                size: "3",
                need: true,
                notes: "Worn",
            });
            expect(clearHiddenFields(row, harness)).toEqual({
                ...EMPTY_HELD_ANSWER,
                check: "not-right",
                issues: ["replace"],
                sameSize: true,
                notes: "Worn",
            });
        });

        it("drops the issues of a Correct row, but keeps what its record lacks", () => {
            const row = heldRow(
                { check: "correct", issues: ["not-held"], need: true, serial: "X1" },
                heldNoSerial,
            );
            expect(clearHiddenFields(row, harness)).toEqual({
                ...EMPTY_HELD_ANSWER,
                check: "correct",
                serial: "X1",
            });
        });

        it("drops a different model on a template with no variants", () => {
            const lamp = { ...harness, variants: [] };
            const row = heldRow({
                check: "not-right",
                issues: ["details", "serial"],
                serial: "L2",
            });
            expect(clearHiddenFields(row, lamp)).toEqual({
                ...EMPTY_HELD_ANSWER,
                check: "not-right",
                issues: ["serial"],
                serial: "L2",
            });
        });

        it("drops a missing row's need after it says I have one", () => {
            const row = missingRow({
                has: "yes",
                variantId: "avao",
                serial: "S",
                need: true,
                size: "2",
            });
            expect(clearHiddenFields(row, harness)).toEqual({
                ...EMPTY_MISSING_ANSWER,
                has: "yes",
                variantId: "avao",
                serial: "S",
            });
        });
    });
});
