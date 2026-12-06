/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import type { I3AuditHeldItem, I3AuditTemplate } from "@/lib/i3-audit-types";
import { NOT_NEEDED } from "@/lib/i3-audit-types";

import {
    answerErrors,
    ANY_VARIANT,
    EMPTY_ANSWER,
    EMPTY_PROPOSAL_ANSWER,
    proposalErrors,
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
