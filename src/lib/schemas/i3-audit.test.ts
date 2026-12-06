/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import type { I3AuditResponse } from "@/lib/i3-audit-types";
import { EMPTY_HELD_ANSWER, EMPTY_MISSING_ANSWER } from "@/lib/i3-audit-validate";

import {
    I3_AUDIT_ANSWERS_MAX,
    I3_AUDIT_COMMENTS_MAX,
    I3_AUDIT_EXTRAS_MAX,
    I3_AUDIT_NOTES_MAX,
    I3AuditHeldAnswerData,
    I3AuditHeldItem,
    I3AuditMissingAnswerData,
    I3AuditResponseData,
    I3AuditTemplate,
} from "./i3-audit";

/** An answer as the form produces it, proposals included. */
const stageOneResponse: I3AuditResponse = {
    held: {
        "d4h-1": { ...EMPTY_HELD_ANSWER, check: "correct", serial: "X1" },
        "d4h-2": {
            ...EMPTY_HELD_ANSWER,
            check: "not-right",
            issues: ["replace"],
            sameSize: false,
            size: "2",
        },
    },
    missing: {
        helmet: { ...EMPTY_MISSING_ANSWER, has: "no", need: false },
        gloves: { ...EMPTY_MISSING_ANSWER, has: null },
    },
    proposals: {
        "soft-shell-jacket": { interest: "yes", fit: "mens", size: "L", notes: "" },
    },
    extras: [{ id: "e1", item: "Head torch", kind: "need", size: "", notes: "" }],
    comments: "All good.",
};

describe("I3AuditResponseData", () => {
    it("parses an answer, dropping the proposals", () => {
        const { proposals: _proposals, ...expected } = stageOneResponse;
        expect(I3AuditResponseData.parse(stageOneResponse)).toEqual(expected);
    });

    it('accepts a missing has: "unsure"', () => {
        const response = {
            ...stageOneResponse,
            missing: { helmet: { ...EMPTY_MISSING_ANSWER, has: "unsure", notes: "Lent out" } },
        };
        expect(I3AuditResponseData.parse(response).missing.helmet.has).toBe("unsure");
    });

    it('rejects has: "own", and a held answer in the old shape', () => {
        const own = {
            ...stageOneResponse,
            missing: { helmet: { ...EMPTY_MISSING_ANSWER, has: "own" } },
        };
        expect(I3AuditResponseData.safeParse(own).success).toBe(false);
        const old = {
            ...stageOneResponse,
            held: { "d4h-1": { ...EMPTY_MISSING_ANSWER, has: "yes" } },
        };
        expect(I3AuditResponseData.safeParse(old).success).toBe(false);
    });

    it("rejects an oversized string", () => {
        const response = { ...stageOneResponse, comments: "x".repeat(I3_AUDIT_COMMENTS_MAX + 1) };
        expect(I3AuditResponseData.safeParse(response).success).toBe(false);

        const notes = {
            ...stageOneResponse,
            missing: {
                helmet: { ...EMPTY_MISSING_ANSWER, notes: "x".repeat(I3_AUDIT_NOTES_MAX + 1) },
            },
        };
        expect(I3AuditResponseData.safeParse(notes).success).toBe(false);
    });

    it("rejects too many answers or extra rows", () => {
        const held = Object.fromEntries(
            Array.from({ length: I3_AUDIT_ANSWERS_MAX + 1 }, (_, i) => [
                `d4h-${i}`,
                EMPTY_HELD_ANSWER,
            ]),
        );
        expect(I3AuditResponseData.safeParse({ ...stageOneResponse, held }).success).toBe(false);

        const extras = Array.from({ length: I3_AUDIT_EXTRAS_MAX + 1 }, (_, i) => ({
            ...stageOneResponse.extras[0],
            id: `e${i}`,
        }));
        expect(I3AuditResponseData.safeParse({ ...stageOneResponse, extras }).success).toBe(false);
    });

    it("rejects an oversized record key", () => {
        const held = { ["k".repeat(101)]: EMPTY_HELD_ANSWER };
        expect(I3AuditResponseData.safeParse({ ...stageOneResponse, held }).success).toBe(false);
    });
});

describe("I3AuditHeldAnswerData", () => {
    const answer = {
        check: "not-right",
        issues: ["details", "replace"],
        serial: "",
        variantId: "falcon",
        need: null,
        sameSize: true,
        size: "",
        notes: "",
    };

    it("parses issues that combine", () => {
        expect(I3AuditHeldAnswerData.parse(answer)).toEqual(answer);
    });

    it("refuses an issue listed twice", () => {
        const twice = { ...answer, issues: ["serial", "serial"] };
        expect(I3AuditHeldAnswerData.safeParse(twice).success).toBe(false);
    });

    it("refuses not-held with any other issue", () => {
        expect(I3AuditHeldAnswerData.safeParse({ ...answer, issues: ["not-held"] }).success).toBe(
            true,
        );
        const withOther = { ...answer, issues: ["not-held", "replace"] };
        expect(I3AuditHeldAnswerData.safeParse(withOther).success).toBe(false);
    });

    it("refuses an unknown issue", () => {
        const unknown = { ...answer, issues: ["lost"] };
        expect(I3AuditHeldAnswerData.safeParse(unknown).success).toBe(false);
    });
});

describe("I3AuditMissingAnswerData", () => {
    it('parses has: "unsure" and refuses has: "own"', () => {
        const answer = {
            has: "unsure",
            serial: "",
            variantId: "",
            need: null,
            size: "",
            notes: "",
        };
        expect(I3AuditMissingAnswerData.parse(answer)).toEqual(answer);
        expect(I3AuditMissingAnswerData.safeParse({ ...answer, has: "own" }).success).toBe(false);
    });
});

describe("snapshots", () => {
    it("parse a template with and without variants", () => {
        const harness = {
            id: "harness",
            category: "Rope",
            name: "Harness",
            variants: [{ id: "avao", label: "Petzl Avao Bod", size: null }],
            requireSN: true,
            sizeOptional: true,
            sizeOptions: [],
        };
        expect(I3AuditTemplate.parse(harness)).toEqual(harness);
        const gloves = { ...harness, variants: [], requireSN: false, sizeOptions: ["S", "M"] };
        expect(I3AuditTemplate.parse(gloves)).toEqual(gloves);
    });

    it("parse a held item and reject an unknown problem", () => {
        const item = {
            id: "123",
            templateId: "harness",
            description: "Petzl Avao Bod",
            serial: null,
            variantId: null,
            problems: ["serial", "variant"],
        };
        expect(I3AuditHeldItem.parse(item)).toEqual(item);
        expect(I3AuditHeldItem.safeParse({ ...item, problems: ["other"] }).success).toBe(false);
    });
});
