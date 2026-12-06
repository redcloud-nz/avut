/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { OTHER_VARIANT } from "@/lib/i3-audit-types";
import { EMPTY_HELD_ANSWER, EMPTY_MISSING_ANSWER } from "@/lib/i3-audit-validate";
import type {
    I3AuditHeldAnswerData,
    I3AuditHeldItem,
    I3AuditMissingAnswerData,
    I3AuditResponseData,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";

import { buildNeedsReport, needsReportCsv, type I3AuditNeedsSource } from "./i3-audit-needs";

const helmet: I3AuditTemplate = {
    id: "helmet",
    category: "PPE",
    name: "Helmet",
    variants: [
        { id: "vertex", label: "Petzl Vertex", size: null },
        { id: "strato", label: "Petzl Strato", size: null },
    ],
    requireSN: false,
    sizeOptions: [],
};
const gloves: I3AuditTemplate = {
    id: "gloves",
    category: "PPE",
    name: "Gloves",
    variants: [],
    requireSN: false,
    sizeOptions: ["S", "M", "L"],
};
const boots: I3AuditTemplate = {
    id: "boots",
    category: "PPE",
    name: "Boots",
    variants: [{ id: "haix", label: "Haix", size: null }],
    requireSN: false,
    sizeOptions: [],
};
const templates = [helmet, gloves, boots];

function held(id: string, templateId: string, variantId: string | null): I3AuditHeldItem {
    return { id, templateId, description: id, serial: null, variantId, problems: [] };
}

/** A held item that needs replacing. */
function replace(fields: Partial<I3AuditHeldAnswerData>): I3AuditHeldAnswerData {
    return { ...EMPTY_HELD_ANSWER, check: "not-right", issues: ["replace"], ...fields };
}

/** A held item they don't have. */
function notHeld(fields: Partial<I3AuditHeldAnswerData>): I3AuditHeldAnswerData {
    return { ...EMPTY_HELD_ANSWER, check: "not-right", issues: ["not-held"], ...fields };
}

function missing(fields: Partial<I3AuditMissingAnswerData>): I3AuditMissingAnswerData {
    return { ...EMPTY_MISSING_ANSWER, ...fields };
}

function response(fields: Partial<I3AuditResponseData>): I3AuditResponseData {
    return { held: {}, missing: {}, extras: [], comments: "", ...fields };
}

function request(
    memberName: string,
    heldItems: I3AuditHeldItem[],
    data: Partial<I3AuditResponseData>,
): I3AuditNeedsSource {
    return { memberName, heldItems, submittedData: response(data) };
}

/** The groups as `[template, variant, size, count, members]`. */
function groupsOf(requests: I3AuditNeedsSource[]) {
    return buildNeedsReport({ templates, requests }).groups.map((group) => [
        group.templateName,
        group.variantLabel,
        group.size,
        group.count,
        group.members,
    ]);
}

describe("buildNeedsReport", () => {
    it("labels a same-size replacement by the held item's variant", () => {
        const requests = [
            request("Ana", [held("1", "helmet", "strato")], {
                held: { "1": replace({ sameSize: true }) },
            }),
        ];
        expect(groupsOf(requests)).toEqual([["Helmet", "Petzl Strato", "Same as 1", 1, ["Ana"]]]);
    });

    it("falls back to the answered variant, then Unknown, for a same-size replacement", () => {
        const noVariant = (id: string) => ({
            ...held(id, "helmet", null),
            problems: ["variant" as const],
        });
        const requests = [
            request("Ana", [noVariant("1")], {
                held: { "1": replace({ sameSize: true, variantId: "vertex" }) },
            }),
            request("Bo", [noVariant("2")], {
                held: { "2": replace({ sameSize: true, variantId: OTHER_VARIANT }) },
            }),
            request("Cy", [held("3", "helmet", null)], {
                held: { "3": replace({ sameSize: true }) },
            }),
        ];
        expect(groupsOf(requests)).toEqual([
            ["Helmet", "Other", "Same size (see notes)", 1, ["Bo"]],
            ["Helmet", "Petzl Vertex", "Same as Petzl Vertex", 1, ["Ana"]],
            ["Helmet", "Unknown", "Same as 3", 1, ["Cy"]],
        ]);
    });

    it("names no variant for a replacement in a different size", () => {
        const requests = [
            request("Ana", [held("1", "helmet", "vertex")], {
                held: { "1": replace({ sameSize: false, size: "56" }) },
            }),
            request("Bo", [held("2", "helmet", "vertex")], {
                held: { "2": replace({ sameSize: false }) },
            }),
        ];
        expect(groupsOf(requests)).toEqual([
            ["Helmet", "—", "56", 1, ["Ana"]],
            ["Helmet", "—", "No size given", 1, ["Bo"]],
        ]);
    });

    it("counts a member who has none, with and without a size", () => {
        const requests = [
            request("Ana", [], {
                missing: { gloves: missing({ has: "no", need: true, size: " M " }) },
            }),
            request("Bo", [], { missing: { gloves: missing({ has: "no", need: true }) } }),
            request("Cy", [], {
                missing: { gloves: missing({ has: "no", need: true, size: "M" }) },
            }),
            request("Di", [held("4", "gloves", null)], {
                held: { "4": notHeld({ need: true, size: "S" }) },
            }),
        ];
        expect(groupsOf(requests)).toEqual([
            ["Gloves", "—", "M", 2, ["Ana", "Cy"]],
            ["Gloves", "—", "No size given", 1, ["Bo"]],
            ["Gloves", "—", "S", 1, ["Di"]],
        ]);
    });

    it("leaves out not needed, unsure, unanswered and kept items", () => {
        const requests = [
            request(
                "Ana",
                [
                    held("1", "helmet", "vertex"),
                    held("2", "helmet", "vertex"),
                    held("3", "boots", null),
                ],
                {
                    held: {
                        "1": notHeld({ need: false }),
                        "2": { ...EMPTY_HELD_ANSWER, check: "correct" },
                        "3": EMPTY_HELD_ANSWER,
                    },
                    missing: {
                        gloves: missing({ has: "no", need: false }),
                        boots: missing({ has: "unsure" }),
                    },
                },
            ),
        ];
        expect(groupsOf(requests)).toEqual([]);
    });

    it("ignores answers to items or templates not in the snapshot", () => {
        const requests = [
            request("Ana", [held("1", "radio", null)], {
                held: { "1": replace({ sameSize: true }), "9": replace({ sameSize: true }) },
                missing: { radio: missing({ has: "no", need: true }) },
            }),
        ];
        expect(groupsOf(requests)).toEqual([]);
    });

    it("groups by template in stored order, then variant, then size, members sorted", () => {
        const requests = [
            request("Zoe", [], {
                missing: {
                    boots: missing({ has: "no", need: true, size: "10" }),
                    helmet: missing({ has: "no", need: true }),
                },
            }),
            request("Ana", [], {
                missing: {
                    boots: missing({ has: "no", need: true, size: "9" }),
                    gloves: missing({ has: "no", need: true, size: "S" }),
                    helmet: missing({ has: "no", need: true }),
                },
            }),
        ];
        expect(groupsOf(requests)).toEqual([
            ["Helmet", "—", "No size given", 2, ["Ana", "Zoe"]],
            ["Gloves", "—", "S", 1, ["Ana"]],
            ["Boots", "—", "9", 1, ["Ana"]],
            ["Boots", "—", "10", 1, ["Zoe"]],
        ]);
        expect(buildNeedsReport({ templates, requests }).groups[0]).toMatchObject({
            templateId: "helmet",
            category: "PPE",
        });
    });

    it("lists extra needs separately, leaving out what they have", () => {
        const requests = [
            request("Zoe", [], {
                extras: [
                    { id: "e1", item: "Head torch ", kind: "need", size: "", notes: "Petzl" },
                    { id: "e2", item: "Knife", kind: "have", size: "", notes: "" },
                    { id: "e3", item: "Whistle", kind: null, size: "", notes: "" },
                ],
            }),
            request("Ana", [], {
                extras: [{ id: "e1", item: "Socks", kind: "need", size: "L", notes: "" }],
            }),
        ];
        expect(buildNeedsReport({ templates, requests })).toEqual({
            groups: [],
            extras: [
                { memberName: "Ana", item: "Socks", size: "L", notes: "" },
                { memberName: "Zoe", item: "Head torch", size: "No size given", notes: "Petzl" },
            ],
        });
    });
});

describe("needsReportCsv", () => {
    it("writes a row per need, then the extra needs, escaping cells", () => {
        const requests = [
            request("Smith, John", [held("1", "helmet", "vertex")], {
                held: { "1": replace({ sameSize: true, notes: 'Cracked "badly"' }) },
                missing: { gloves: missing({ has: "no", need: true, size: "M" }) },
                extras: [{ id: "e1", item: "=Torch", kind: "need", size: "", notes: "" }],
            }),
            request("Ana Lee", [], {
                missing: { gloves: missing({ has: "no", need: true, size: "M" }) },
            }),
        ];
        expect(needsReportCsv({ templates, requests }).split("\r\n")).toEqual([
            "Template,Variant,Size,Member,Reason,Notes",
            `Helmet,Petzl Vertex,Same as 1,"Smith, John",Replacement,"Cracked ""badly"""`,
            "Gloves,—,M,Ana Lee,Has none,",
            `Gloves,—,M,"Smith, John",Has none,`,
            `(not on list),'=Torch,No size given,"Smith, John",,`,
            "",
        ]);
    });
});
