/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import type { I3AuditHeldItem, I3AuditTemplate } from "@/lib/i3-audit-types";
import { NOT_NEEDED } from "@/lib/i3-audit-types";
import type { I3AuditHeldAnswerData, I3AuditMissingAnswerData } from "@/lib/schemas/i3-audit";

import {
    answerErrors,
    answerErrorsNext,
    ANY_VARIANT,
    clearHiddenFields,
    EMPTY_ANSWER,
    EMPTY_HELD_ANSWER,
    EMPTY_MISSING_ANSWER,
    EMPTY_PROPOSAL_ANSWER,
    holds,
    needReason,
    needSize,
    NO_SIZE,
    proposalErrors,
    visibleFields,
    visibleFieldsNext,
    wantsOne,
    wantsOneNext,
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

describe("answerErrors", () => {
    it("asks for Have first", () => {
        expect(Object.keys(answerErrors(EMPTY_ANSWER, harness, heldComplete))).toEqual(["has"]);
    });

    it("asks a held item only for what its record lacks", () => {
        const answer = { ...EMPTY_ANSWER, has: "yes" as const };
        expect(answerErrors(answer, harness, heldComplete)).toEqual({});
        expect(Object.keys(answerErrors(answer, harness, heldNoSerial))).toEqual(["serial"]);
    });

    it("asks an unrecorded item for its variant and serial", () => {
        const answer = { ...EMPTY_ANSWER, has: "yes" as const };
        expect(Object.keys(answerErrors(answer, harness, null)).sort()).toEqual([
            "serial",
            "variantId",
        ]);
    });

    it("asks a replacement for same-or-different, a variant when different, and a size", () => {
        const base = { ...EMPTY_ANSWER, has: "yes" as const, replace: true };
        expect(Object.keys(answerErrors(base, harness, heldComplete))).toEqual(["replaceWith"]);
        expect(
            Object.keys(answerErrors({ ...base, replaceWith: "same" }, harness, heldComplete)),
        ).toEqual(["size"]);
        expect(
            Object.keys(
                answerErrors({ ...base, replaceWith: "different" }, harness, heldComplete),
            ).sort(),
        ).toEqual(["size", "wantVariantId"]);
    });

    it("asks a No for the variant they want, and a size unless they need none", () => {
        const no = { ...EMPTY_ANSWER, has: "no" as const };
        expect(Object.keys(answerErrors(no, harness, heldComplete))).toEqual(["wantVariantId"]);
        expect(
            Object.keys(answerErrors({ ...no, wantVariantId: "falcon" }, harness, heldComplete)),
        ).toEqual(["size"]);
        expect(answerErrors({ ...no, wantVariantId: NOT_NEEDED }, harness, heldComplete)).toEqual(
            {},
        );
    });
});

describe("answerErrors for an officer", () => {
    it("speaks of the member, not to them", () => {
        const yes = { ...EMPTY_ANSWER, has: "yes" as const };
        const no = { ...EMPTY_ANSWER, has: "no" as const };
        expect(answerErrors(yes, harness, null, "officer").variantId).toBe(
            "Please pick which one they have.",
        );
        expect(
            answerErrors({ ...yes, replace: true }, harness, heldComplete, "officer").replaceWith,
        ).toBe("Same as they have, or a different one?");
        expect(answerErrors(no, harness, null, "officer").wantVariantId).toBe(
            "Please pick one, or say they don't need one.",
        );
        expect(
            answerErrors({ ...no, wantVariantId: "falcon" }, harness, null, "officer").size,
        ).toBe("Please give their size.");
    });
});

describe("a template with no variants", () => {
    const lamp = { ...harness, variants: [], requireSN: false };
    const heldLamp = {
        ...heldComplete,
        templateId: "lamp",
        variantId: null,
        problems: ["variant" as const],
    };

    it("asks a replacement only its size: there's no variant to differ by", () => {
        const answer = { ...EMPTY_ANSWER, has: "yes" as const, replace: true };
        expect(answerErrors(answer, lamp, heldComplete)).toEqual({
            size: "Please give your size.",
        });
    });

    it("doesn't ask which one they hold, even when the record lacks a brand/model", () => {
        expect(answerErrors({ ...EMPTY_ANSWER, has: "yes" }, lamp, heldLamp)).toEqual({});
    });
});

describe("a template with no variants and no sizes", () => {
    // How a sent I3 audit offers a template with no variants: a free-text size, optional.
    const overall = {
        ...harness,
        id: "overall",
        variants: [],
        requireSN: false,
        sizeOptional: true,
        sizeOptions: [],
    };

    it("asks a No that needs one for a size, but doesn't require it", () => {
        const wants = { ...EMPTY_ANSWER, has: "no" as const, wantVariantId: ANY_VARIANT };
        expect(visibleFields(wants, overall, null).has("size")).toBe(true);
        expect(answerErrors(wants, overall, null)).toEqual({});
        expect(wantsOne(wants)).toBe(true);
    });

    it("asks a replacement for a size straight away: there's no variant to pick first", () => {
        const replace = { ...EMPTY_ANSWER, has: "yes" as const, replace: true };
        expect(visibleFields(replace, overall, null).has("size")).toBe(true);
        expect(answerErrors(replace, overall, null)).toEqual({});
    });

    it("still needs the No answered with whether they want one", () => {
        expect(answerErrors({ ...EMPTY_ANSWER, has: "no" }, overall, null)).toEqual({
            wantVariantId: "Please pick one, or say you don't need one.",
        });
    });

    it("requires the size when it isn't optional", () => {
        const required = { ...overall, sizeOptional: false };
        const wants = { ...EMPTY_ANSWER, has: "no" as const, wantVariantId: ANY_VARIANT };
        expect(answerErrors(wants, required, null)).toEqual({ size: "Please give your size." });
    });
});

describe("an optional item", () => {
    const key = { ...harness, optional: true };

    it("asks nothing more of a No, held or not", () => {
        const no = { ...EMPTY_ANSWER, has: "no" as const };
        expect(answerErrors(no, key, null)).toEqual({});
        expect(answerErrors(no, key, heldComplete)).toEqual({});
        expect(wantsOne(no)).toBe(false);
    });

    it("asks a Yes for its details like any other item", () => {
        const yes = { ...EMPTY_ANSWER, has: "yes" as const };
        expect(Object.keys(answerErrors(yes, key, null)).sort()).toEqual(["serial", "variantId"]);
    });
});

describe("not sure", () => {
    it("is answered, asks nothing more, and needs nothing", () => {
        const unsure = { ...EMPTY_ANSWER, has: "unsure" as const };
        expect(answerErrors(unsure, harness, heldNoSerial)).toEqual({});
        expect(answerErrors(unsure, harness, null)).toEqual({});
        expect([...visibleFields(unsure, harness, heldNoSerial)]).toEqual(["has"]);
        expect([...visibleFields(unsure, harness, null)]).toEqual(["has"]);
        expect(wantsOne(unsure)).toBe(false);
    });
});

describe("using their own", () => {
    it("asks nothing more, and needs nothing", () => {
        const own = { ...EMPTY_ANSWER, has: "own" as const };
        expect(answerErrors(own, harness, heldNoSerial)).toEqual({});
        expect(answerErrors(own, harness, null)).toEqual({});
        expect(wantsOne(own)).toBe(false);
    });
});

describe("wantsOne", () => {
    it("is a replacement, or a No that names a variant", () => {
        expect(wantsOne({ ...EMPTY_ANSWER, has: "yes", replace: true })).toBe(true);
        expect(wantsOne({ ...EMPTY_ANSWER, has: "no", wantVariantId: "avao" })).toBe(true);
        expect(wantsOne({ ...EMPTY_ANSWER, has: "no", wantVariantId: NOT_NEEDED })).toBe(false);
        expect(wantsOne({ ...EMPTY_ANSWER, has: "yes" })).toBe(false);
    });
});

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

    describe("answerErrorsNext on a held row", () => {
        it("asks Correct or not first, and nothing more of Correct with a complete record", () => {
            expect(answerErrorsNext(heldRow({}), harness)).toEqual({
                check: "Please answer this one.",
            });
            expect(answerErrorsNext(heldRow({ check: "correct" }), harness)).toEqual({});
        });

        it("asks a Correct row what its record lacks", () => {
            const row = heldRow(
                { check: "correct" },
                { ...heldNoSerial, problems: ["serial", "variant"] },
            );
            expect(Object.keys(answerErrorsNext(row, harness)).sort()).toEqual([
                "serial",
                "variantId",
            ]);
        });

        it("asks what's not right, then each issue's own fields", () => {
            expect(answerErrorsNext(heldRow({ check: "not-right" }), harness)).toEqual({
                issues: "Please say what's not right.",
            });
            const all = heldRow({ check: "not-right", issues: ["details", "serial", "replace"] });
            expect(Object.keys(answerErrorsNext(all, harness)).sort()).toEqual([
                "sameSize",
                "serial",
                "variantId",
            ]);
            const different = heldRow({ check: "not-right", issues: ["replace"], sameSize: false });
            expect(answerErrorsNext(different, harness)).toEqual({
                size: "Please give your size.",
            });
        });

        it("asks I don't have it whether they need one, then a size", () => {
            const notHeld = heldRow({ check: "not-right", issues: ["not-held"] }, heldNoSerial);
            expect(answerErrorsNext(notHeld, harness, "officer")).toEqual({
                need: "Do they need one?",
            });
            const needs = { ...notHeld, answer: { ...notHeld.answer, need: true } };
            expect(answerErrorsNext(needs, harness)).toEqual({ size: "Please give your size." });
            const doesnt = { ...notHeld, answer: { ...notHeld.answer, need: false } };
            expect(answerErrorsNext(doesnt, harness)).toEqual({});
        });

        it("doesn't offer a different model without variants", () => {
            const lamp = { ...harness, variants: [], requireSN: false };
            const row = heldRow({ check: "not-right", issues: ["details"] });
            expect(answerErrorsNext(row, lamp)).toEqual({
                issues: "Please say what's not right.",
            });
            expect(visibleFieldsNext(row, lamp).has("variantId")).toBe(false);
        });
    });

    describe("answerErrorsNext on a missing row", () => {
        it("asks I have one for its variant and serial", () => {
            expect(answerErrorsNext(missingRow({}), harness)).toEqual({
                has: "Please answer this one.",
            });
            const yes = missingRow({ has: "yes" });
            expect(Object.keys(answerErrorsNext(yes, harness)).sort()).toEqual([
                "serial",
                "variantId",
            ]);
        });

        it("asks I don't have one whether they need one, then a size", () => {
            expect(Object.keys(answerErrorsNext(missingRow({ has: "no" }), harness))).toEqual([
                "need",
            ]);
            const needs = missingRow({ has: "no", need: true });
            expect(Object.keys(answerErrorsNext(needs, harness))).toEqual(["size"]);
            const optionalSize = { ...harness, sizeOptional: true, sizeOptions: [] };
            expect(answerErrorsNext(needs, optionalSize)).toEqual({});
        });

        it("asks nothing more of Not sure", () => {
            const unsure = missingRow({ has: "unsure" });
            expect(answerErrorsNext(unsure, harness)).toEqual({});
            expect([...visibleFieldsNext(unsure, harness)]).toEqual(["has"]);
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

    describe("wantsOneNext and needReason", () => {
        it("is a replacement, or a need after not having one", () => {
            const replace = heldRow({ check: "not-right", issues: ["replace"] });
            expect(wantsOneNext(replace, harness)).toBe(true);
            expect(needReason(replace, harness)).toBe("Replacement");

            const notHeld = heldRow({ check: "not-right", issues: ["not-held"], need: true });
            expect(wantsOneNext(notHeld, harness)).toBe(true);
            expect(needReason(notHeld, harness)).toBe("Has none");
            const noNeed = heldRow({ check: "not-right", issues: ["not-held"], need: false });
            expect(wantsOneNext(noNeed, harness)).toBe(false);

            expect(needReason(missingRow({ has: "no", need: true }), harness)).toBe("Has none");
            expect(wantsOneNext(missingRow({ has: "no", need: false }), harness)).toBe(false);
        });

        it("ignores hidden fields", () => {
            const staleIssue = heldRow({ check: "correct", issues: ["replace"] });
            expect(wantsOneNext(staleIssue, harness)).toBe(false);
            expect(wantsOneNext(missingRow({ has: "yes", need: true }), harness)).toBe(false);
            expect(needReason(heldRow({ check: "correct" }), harness)).toBeNull();
        });

        it("asks nothing of an optional item they don't have", () => {
            const key = { ...harness, optional: true };
            expect(wantsOneNext(missingRow({ has: "no", need: true }), key)).toBe(false);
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
