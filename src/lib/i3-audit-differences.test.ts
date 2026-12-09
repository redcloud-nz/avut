/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import {
    diffAnswers,
    type I3AuditDiffInput,
    type I3AuditLiveItem,
} from "@/lib/i3-audit-differences";
import { OTHER_VARIANT } from "@/lib/i3-audit-types";
import { EMPTY_HELD_ANSWER, EMPTY_MISSING_ANSWER } from "@/lib/i3-audit-validate";
import type {
    I3AuditHeldAnswerData,
    I3AuditHeldItem,
    I3AuditMissingAnswerData,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";

const harness: I3AuditTemplate = {
    id: "harness",
    category: "Rope",
    name: "Harness",
    variants: [
        { id: "avao", label: "Petzl Avao", size: null },
        { id: "falcon", label: "Petzl Falcon", size: null },
        { id: "nolink", label: "Unlinked variant", size: null },
    ],
    requireSN: true,
    sizeOptions: [],
};

const helmet: I3AuditTemplate = {
    id: "helmet",
    category: "PPE",
    name: "Helmet",
    variants: [],
    requireSN: false,
    sizeOptions: [],
};

function liveItem(id: number, overrides: Partial<I3AuditLiveItem> = {}): I3AuditLiveItem {
    return {
        id,
        ref: `R${id}`,
        serial: "SN1",
        kind: { resourceType: "EquipmentKind", id: 100, title: "Harness" },
        brand: { resourceType: "EquipmentBrand", id: 1, title: "Petzl" },
        model: { resourceType: "EquipmentModel", id: 11, title: "Avao" },
        ...overrides,
    };
}

function held(id: number, templateId = harness.id): I3AuditHeldItem {
    return {
        id: String(id),
        templateId,
        description: "Petzl Avao",
        serial: "SN1",
        variantId: "avao",
        problems: [],
    };
}

const yes: I3AuditHeldAnswerData = { ...EMPTY_HELD_ANSWER, check: "correct" };
/** Has it, but it's a different model and serial: spread in the ones they gave. */
const differs: I3AuditHeldAnswerData = {
    ...EMPTY_HELD_ANSWER,
    check: "not-right",
    issues: ["details", "serial"],
};
const no: I3AuditHeldAnswerData = {
    ...EMPTY_HELD_ANSWER,
    check: "not-right",
    issues: ["not-held"],
    need: false,
};
const missingHas: I3AuditMissingAnswerData = { ...EMPTY_MISSING_ANSWER, has: "yes" };

/** One held harness (item 1), live with the member, answered `heldAnswer`. */
function input(
    overrides: Partial<I3AuditDiffInput> = {},
    heldAnswer: I3AuditHeldAnswerData = yes,
): I3AuditDiffInput {
    return {
        templates: [harness, helmet],
        liveTemplateIds: [harness.id, helmet.id],
        snapshotHeld: [held(1)],
        live: { [harness.id]: [liveItem(1)], [helmet.id]: [] },
        answer: { held: { "1": heldAnswer }, missing: {}, extras: [], comments: "" },
        openTasks: [],
        permissions: { update: true, create: true },
        inTeam: true,
        variantD4H: {
            avao: { brandId: 1, brandTitle: "Petzl", modelId: 11, modelTitle: "Avao" },
            falcon: { brandId: 1, brandTitle: "Petzl", modelId: 12, modelTitle: "Falcon" },
        },
        templateD4H: {
            [harness.id]: { kindTitle: "Harness" },
            [helmet.id]: { kindTitle: "Helmet" },
        },
        ...overrides,
    };
}

describe("diffAnswers", () => {
    it("finds nothing when the answer agrees with D4H", () => {
        expect(diffAnswers(input())).toEqual([]);
        expect(diffAnswers(input({}, { ...differs, serial: " SN1 ", variantId: "avao" }))).toEqual(
            [],
        );
    });

    describe("NotHeld", () => {
        it("is a PATCH to LOST with UPDATE", () => {
            expect(diffAnswers(input({}, no))).toEqual([
                expect.objectContaining({
                    key: "notheld:1:lost",
                    kind: "NotHeld",
                    itemId: 1,
                    label: "#R1 Harness",
                    fix: { type: "patch-lost" },
                    state: "selectable",
                }),
            ]);
        });

        it("falls back to a MarkLost task without UPDATE", () => {
            expect(
                diffAnswers(input({ permissions: { update: false, create: true } }, no)),
            ).toEqual([
                expect.objectContaining({
                    key: "notheld:1:task-lost",
                    kind: "NotHeld",
                    fix: { type: "task", taskKind: "MarkLost" },
                    state: "selectable",
                }),
            ]);
        });

        it("is Queued with an open MarkLost task, even with UPDATE", () => {
            const [difference] = diffAnswers(
                input({ openTasks: [{ resourceId: 1, kind: "MarkLost" }] }, no),
            );
            expect(difference).toMatchObject({
                fix: { type: "task", taskKind: "MarkLost" },
                state: "queued",
            });
        });

        it("is suppressed to info by an open Retire task", () => {
            const [difference] = diffAnswers(
                input({ openTasks: [{ resourceId: 1, kind: "Retire" }] }, no),
            );
            expect(difference).toMatchObject({
                kind: "NotHeld",
                fix: null,
                state: "info",
                reason: "Returned: retire task open",
            });
        });

        it("ignores an open task on another item or of another kind", () => {
            const [difference] = diffAnswers(
                input(
                    {
                        openTasks: [
                            { resourceId: 2, kind: "MarkLost" },
                            { resourceId: 1, kind: "SetSerial" },
                        ],
                    },
                    no,
                ),
            );
            expect(difference).toMatchObject({ fix: { type: "patch-lost" }, state: "selectable" });
        });

        it("finds nothing when the item already left the member", () => {
            expect(diffAnswers(input({ live: { [harness.id]: [] } }, no))).toEqual([]);
        });
    });

    describe("Serial", () => {
        it("queues a SetSerial task when the serial differs", () => {
            expect(diffAnswers(input({}, { ...differs, serial: " SN2 " }))).toEqual([
                expect.objectContaining({
                    key: "serial:1:task-serial=SN2",
                    kind: "Serial",
                    fix: { type: "task", taskKind: "SetSerial", serial: "SN2" },
                    state: "selectable",
                }),
            ]);
        });

        it("compares against a live item with no serial", () => {
            const [difference] = diffAnswers(
                input(
                    { live: { [harness.id]: [liveItem(1, { serial: null })] } },
                    { ...differs, serial: "SN2" },
                ),
            );
            expect(difference).toMatchObject({
                kind: "Serial",
                detail: expect.stringContaining("no serial"),
            });
        });

        it("is Queued with an open SetSerial task", () => {
            const [difference] = diffAnswers(
                input(
                    { openTasks: [{ resourceId: 1, kind: "SetSerial" }] },
                    { ...differs, serial: "SN2" },
                ),
            );
            expect(difference).toMatchObject({ kind: "Serial", state: "queued" });
        });

        it("isn't Queued by an open SetVariant task", () => {
            const [difference] = diffAnswers(
                input(
                    { openTasks: [{ resourceId: 1, kind: "SetVariant" }] },
                    { ...differs, serial: "SN2" },
                ),
            );
            expect(difference).toMatchObject({ kind: "Serial", state: "selectable" });
        });

        it("names the serial in the key, encoded", () => {
            const [difference] = diffAnswers(input({}, { ...differs, serial: "A:1/2" }));
            expect(difference.key).toBe("serial:1:task-serial=A%3A1%2F2");
        });

        it("ignores a blank serial", () => {
            expect(diffAnswers(input({}, { ...differs, serial: "   " }))).toEqual([]);
        });
    });

    describe("Variant", () => {
        it("queues a SetVariant task with the variant's D4H ids and titles", () => {
            expect(diffAnswers(input({}, { ...differs, variantId: "falcon" }))).toEqual([
                expect.objectContaining({
                    key: "variant:1:task-variant=1/12",
                    kind: "Variant",
                    fix: {
                        type: "task",
                        taskKind: "SetVariant",
                        brandId: 1,
                        brand: "Petzl",
                        modelId: 12,
                        model: "Falcon",
                    },
                    state: "selectable",
                }),
            ]);
        });

        it("is Queued with an open SetVariant task", () => {
            const [difference] = diffAnswers(
                input(
                    { openTasks: [{ resourceId: 1, kind: "SetVariant" }] },
                    { ...differs, variantId: "falcon" },
                ),
            );
            expect(difference).toMatchObject({ kind: "Variant", state: "queued" });
        });

        it("is unavailable when the variant has no D4H record", () => {
            const [difference] = diffAnswers(input({}, { ...differs, variantId: "nolink" }));
            expect(difference).toMatchObject({
                kind: "Variant",
                fix: null,
                state: "unavailable",
                reason: "Variant no longer linked to D4H",
            });
        });

        it("is info with no fix for a model picked as Other, quoting the notes", () => {
            expect(
                diffAnswers(
                    input({}, { ...differs, variantId: OTHER_VARIANT, notes: " Edelrid Jay " }),
                ),
            ).toEqual([
                {
                    key: "variant:1",
                    kind: "Variant",
                    templateId: harness.id,
                    itemId: 1,
                    label: "#R1 Harness",
                    detail: "D4H: Petzl Avao; they said something else: Edelrid Jay",
                    fix: null,
                    state: "info",
                },
            ]);
            const [difference] = diffAnswers(input({}, { ...differs, variantId: OTHER_VARIANT }));
            expect(difference.detail).toBe("D4H: Petzl Avao; they said something else");
        });

        it("lists a serial and a variant difference on the same item", () => {
            const differences = diffAnswers(
                input({}, { ...differs, serial: "SN2", variantId: "falcon" }),
            );
            expect(differences.map((difference) => difference.key)).toEqual([
                "serial:1:task-serial=SN2",
                "variant:1:task-variant=1/12",
            ]);
        });
    });

    describe("the checklist", () => {
        it("finds nothing for a Correct item, whatever stale fields it carries", () => {
            expect(diffAnswers(input({}, { ...yes, serial: "SN2", variantId: "falcon" }))).toEqual(
                [],
            );
        });

        it("finds nothing for a replacement", () => {
            expect(
                diffAnswers(
                    input({}, { ...yes, check: "not-right", issues: ["replace"], sameSize: true }),
                ),
            ).toEqual([]);
        });

        it("reads only the issue ticked: a different serial", () => {
            const answer: I3AuditHeldAnswerData = {
                ...yes,
                check: "not-right",
                issues: ["serial"],
                serial: "SN2",
                // Pre-filled for "different model", then un-ticked.
                variantId: "falcon",
            };
            expect(diffAnswers(input({}, answer)).map(({ key }) => key)).toEqual([
                "serial:1:task-serial=SN2",
            ]);
        });

        it("reads only the issue ticked: a different model", () => {
            const answer: I3AuditHeldAnswerData = {
                ...yes,
                check: "not-right",
                issues: ["details"],
                variantId: "falcon",
                // A stale serial from an un-ticked "serial is different".
                serial: "SN2",
            };
            expect(diffAnswers(input({}, answer)).map(({ key }) => key)).toEqual([
                "variant:1:task-variant=1/12",
            ]);
        });

        it("compares what the record was missing, answered on a Correct row", () => {
            const differences = diffAnswers(
                input(
                    {
                        snapshotHeld: [
                            {
                                ...held(1),
                                serial: null,
                                variantId: null,
                                problems: ["serial", "variant"],
                            },
                        ],
                    },
                    { ...yes, serial: "SN2", variantId: "falcon" },
                ),
            );
            expect(differences.map(({ key }) => key)).toEqual([
                "serial:1:task-serial=SN2",
                "variant:1:task-variant=1/12",
            ]);
        });

        it("ignores what a missing row didn't ask", () => {
            const differences = diffAnswers(
                input({
                    snapshotHeld: [],
                    live: { [harness.id]: [], [helmet.id]: [] },
                    answer: {
                        held: {},
                        missing: {
                            [helmet.id]: { ...missingHas, serial: "H1", variantId: "falcon" },
                        },
                        extras: [],
                        comments: "",
                    },
                }),
            );
            expect(differences).toEqual([
                expect.objectContaining({
                    key: "unrecorded:helmet:create=-/-",
                    fix: { type: "create", variant: null, serial: null },
                }),
            ]);
        });
    });

    describe("Gone", () => {
        it("is info when a held item answered Yes is no longer live with the member", () => {
            expect(
                diffAnswers(input({ live: { [harness.id]: [] } }, { ...differs, serial: "SN2" })),
            ).toEqual([
                expect.objectContaining({
                    key: "gone:1",
                    kind: "Gone",
                    label: "Petzl Avao",
                    fix: null,
                    state: "info",
                }),
            ]);
        });
    });

    describe("Unrecorded", () => {
        const missingYes = (answer: Partial<I3AuditMissingAnswerData> = {}) => ({
            snapshotHeld: [],
            live: { [harness.id]: [], [helmet.id]: [] },
            answer: {
                held: {},
                missing: { [harness.id]: { ...missingHas, ...answer } },
                extras: [],
                comments: "",
            },
        });

        it("creates the item, with the picked variant and serial", () => {
            expect(
                diffAnswers(input(missingYes({ variantId: "falcon", serial: " SN9 " }))),
            ).toEqual([
                expect.objectContaining({
                    key: "unrecorded:harness:create=1/12/SN9",
                    kind: "Unrecorded",
                    templateId: harness.id,
                    itemId: null,
                    label: "Harness",
                    fix: {
                        type: "create",
                        variant: {
                            brandId: 1,
                            brandTitle: "Petzl",
                            modelId: 12,
                            modelTitle: "Falcon",
                        },
                        serial: "SN9",
                    },
                    state: "selectable",
                }),
            ]);
        });

        it("creates with no variant for OTHER_VARIANT or an unlinked one, and no blank serial", () => {
            for (const variantId of [OTHER_VARIANT, "nolink", ""]) {
                const [difference] = diffAnswers(input(missingYes({ variantId, serial: " " })));
                expect(difference.fix).toEqual({ type: "create", variant: null, serial: null });
                expect(difference.key).toBe("unrecorded:harness:create=-/-");
            }
        });

        it("is unavailable without CREATE", () => {
            const [difference] = diffAnswers(
                input({ ...missingYes(), permissions: { update: true, create: false } }),
            );
            expect(difference).toMatchObject({
                state: "unavailable",
                reason: "Needs D4H Equipment CREATE",
            });
        });

        it("is unavailable for a member no longer in the D4H team", () => {
            const [difference] = diffAnswers(input({ ...missingYes(), inTeam: false }));
            expect(difference).toMatchObject({
                state: "unavailable",
                reason: "No longer in the D4H team",
            });
        });

        it("drops out once the member live-holds an item of that kind", () => {
            expect(
                diffAnswers(
                    input({
                        ...missingYes(),
                        live: { [harness.id]: [liveItem(5)], [helmet.id]: [] },
                    }),
                ),
            ).toEqual([]);
        });

        it("ignores a missing template answered No or Not sure", () => {
            const base = missingYes();
            for (const has of ["no", "unsure", null] as const) {
                expect(
                    diffAnswers(
                        input({
                            ...base,
                            answer: {
                                ...base.answer,
                                missing: { [harness.id]: { ...EMPTY_MISSING_ANSWER, has } },
                            },
                        }),
                    ),
                ).toEqual([]);
            }
        });
    });

    describe("a member no longer in the D4H team", () => {
        it("is still compared for held items", () => {
            const [difference] = diffAnswers(input({ inTeam: false }, no));
            expect(difference).toMatchObject({ kind: "NotHeld", state: "selectable" });
        });
    });

    describe("an unlinked template", () => {
        it("shows its answered lines as info only", () => {
            const differences = diffAnswers(
                input(
                    {
                        liveTemplateIds: [helmet.id],
                        live: { [helmet.id]: [] },
                        answer: {
                            held: { "1": no },
                            missing: { [harness.id]: missingHas },
                            extras: [],
                            comments: "",
                        },
                    },
                    no,
                ),
            );
            expect(differences).toEqual([
                {
                    key: "unlinked:harness",
                    kind: "Unlinked",
                    templateId: harness.id,
                    itemId: null,
                    label: "Harness",
                    detail: "Template no longer linked to D4H",
                    fix: null,
                    state: "info",
                },
            ]);
        });

        it("says nothing when none of its lines are answered", () => {
            expect(
                diffAnswers(
                    input(
                        { liveTemplateIds: [helmet.id], live: { [helmet.id]: [] } },
                        EMPTY_HELD_ANSWER,
                    ),
                ),
            ).toEqual([]);
        });
    });

    it("ignores unanswered and extra rows", () => {
        expect(diffAnswers(input({}, EMPTY_HELD_ANSWER))).toEqual([]);
        const base = input();
        expect(
            diffAnswers({
                ...base,
                answer: {
                    ...base.answer,
                    extras: [{ id: "x", item: "Knife", kind: "have", size: "", notes: "" }],
                },
            }),
        ).toEqual([]);
    });

    it("lists differences in the stored templates' order", () => {
        const differences = diffAnswers(
            input({
                templates: [helmet, harness],
                snapshotHeld: [held(1), held(2, helmet.id)],
                live: {
                    [harness.id]: [liveItem(1)],
                    [helmet.id]: [
                        liveItem(2, {
                            kind: { resourceType: "EquipmentKind", id: 50, title: "Helmet" },
                        }),
                    ],
                },
                answer: { held: { "1": no, "2": no }, missing: {}, extras: [], comments: "" },
            }),
        );
        expect(differences.map((difference) => difference.key)).toEqual([
            "notheld:2:lost",
            "notheld:1:lost",
        ]);
    });
});
