/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    OTHER_VARIANT,
    type I3AuditAnswer,
    type I3AuditHeldItem,
    type I3AuditProposal,
    type I3AuditResponse,
    type I3AuditTemplate,
} from "@/lib/i3-audit-types";
import { ANY_VARIANT, wantsOne } from "@/lib/i3-audit-validate";

function variantLabel(template: I3AuditTemplate, variantId: string, notes: string): string {
    if (variantId === OTHER_VARIANT) return notes.trim() ? `Other: ${notes.trim()}` : "Other";
    if (variantId === ANY_VARIANT || variantId === "") return "Any";
    return template.variants.find((variant) => variant.id === variantId)?.label ?? variantId;
}

/** A held item's D4H description, unless it only repeats the template's name. */
export function heldDescription(held: I3AuditHeldItem, template: I3AuditTemplate): string {
    return held.description.trim().toLowerCase() === template.name.trim().toLowerCase()
        ? ""
        : held.description;
}

const HAS_LABELS = { yes: "Yes", no: "No", unsure: "Not sure", own: "Uses their own" } as const;

const INTEREST_LABELS = { yes: "Yes", no: "No", unsure: "Not sure" } as const;

/**
 * A submitted I3 audit's answers: what the member said about each item they were asked about, and
 * what they need (the purchase list).
 */
export function I3Audit_Summary({
    templates,
    heldItems,
    proposals = [],
    response,
    intro = true,
    onRestart,
}: {
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    proposals?: I3AuditProposal[];
    response: I3AuditResponse;
    /** Opens with the member's "Thanks, that's everything" card. Off where an admin reads it. */
    intro?: boolean;
    onRestart?: () => void;
}) {
    const templateById = new Map(templates.map((template) => [template.id, template]));

    type Row = {
        template: I3AuditTemplate;
        answer: I3AuditAnswer;
        held: I3AuditHeldItem | null;
    };
    const rows: Row[] = [
        ...heldItems.flatMap((held) => {
            const template = templateById.get(held.templateId);
            const answer = response.held[held.id];
            return template && answer ? [{ template, answer, held }] : [];
        }),
        ...Object.entries(response.missing).flatMap(([templateId, answer]) => {
            const template = templateById.get(templateId);
            return template ? [{ template, answer, held: null }] : [];
        }),
    ];

    const needs = [
        ...rows
            .filter(({ answer }) => wantsOne(answer))
            .map(({ template, answer, held }) => {
                const variantId =
                    answer.has === "yes" && answer.replaceWith === "same"
                        ? (held?.variantId ?? answer.variantId)
                        : answer.wantVariantId;
                return [
                    template.name,
                    variantLabel(template, variantId, answer.notes),
                    answer.size || "—",
                    answer.has === "yes" ? "Replacement" : "Doesn't have",
                ];
            }),
        ...response.extras
            .filter((extra) => extra.kind === "need")
            .map((extra) => [extra.item, extra.notes || "—", extra.size || "—", "Not on the list"]),
    ];

    // Every item they were asked about, in the list's order.
    const templateOrder = new Map(templates.map((template, index) => [template.id, index]));
    const equipment = [
        ...rows
            .toSorted(
                (a, b) =>
                    (templateOrder.get(a.template.id) ?? 0) -
                    (templateOrder.get(b.template.id) ?? 0),
            )
            .map(({ template, answer, held }) => {
                const notes = answer.notes.trim();
                // "Other" is labelled with the notes, here or under Needs.
                const notesShown =
                    answer.variantId === OTHER_VARIANT || answer.wantVariantId === OTHER_VARIANT;
                const details = [
                    answer.variantId
                        ? variantLabel(template, answer.variantId, notes)
                        : held && heldDescription(held, template),
                    (answer.serial.trim() || held?.serial) &&
                        `S/N ${answer.serial.trim() || held?.serial}`,
                    !notesShown && notes,
                ].filter(Boolean);
                return [
                    template.name,
                    // An admin can also read a form that hasn't been submitted.
                    answer.has === null ? "Not answered" : HAS_LABELS[answer.has],
                    details.join(" · ") || "—",
                ];
            }),
        ...response.extras
            .filter((extra) => extra.kind === "have")
            .map((extra) => [
                extra.item,
                "Yes",
                ["Not on the list", extra.notes.trim()].filter(Boolean).join(" · "),
            ]),
    ];

    return (
        <div className="flex flex-col gap-6">
            {intro && (
                <Card>
                    <CardHeader>
                        <CardTitle className="text-xl">Thanks, that&apos;s everything</CardTitle>
                        <CardDescription>
                            Below is what the equipment officer receives from your answers.
                        </CardDescription>
                    </CardHeader>
                </Card>
            )}

            <SummaryTable
                title="Equipment"
                empty="No items to check."
                headings={["Item", "Has", "Details"]}
                rows={equipment}
            />
            <SummaryTable
                title="Needs"
                empty="Nothing needed."
                headings={["Item", "Which", "Size", "Why"]}
                rows={needs}
            />
            {proposals.length > 0 && (
                <SummaryTable
                    title="Interest"
                    empty=""
                    headings={["Item", "Would use one", "Size", "Comments"]}
                    rows={proposals.map((proposal) => {
                        const answer = response.proposals?.[proposal.id];
                        return [
                            proposal.name,
                            INTEREST_LABELS[answer?.interest ?? "unsure"],
                            answer?.size
                                ? [
                                      proposal.fits.length > 1 &&
                                          proposal.fits.find((f) => f.id === answer.fit)?.label,
                                      answer.size,
                                  ]
                                      .filter(Boolean)
                                      .join(" ")
                                : "—",
                            answer?.notes || "—",
                        ];
                    })}
                />
            )}
            {response.comments.trim() !== "" && (
                <Card>
                    <CardHeader>
                        <CardTitle>Comments</CardTitle>
                    </CardHeader>
                    <CardContent className="text-sm whitespace-pre-wrap">
                        {response.comments}
                    </CardContent>
                </Card>
            )}
            {onRestart && (
                <Button variant="outline" className="self-start" onClick={onRestart}>
                    Start again
                </Button>
            )}
        </div>
    );
}

function SummaryTable({
    title,
    empty,
    headings,
    rows,
}: {
    title: string;
    empty: string;
    headings: string[];
    rows: string[][];
}) {
    return (
        <Card>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
            </CardHeader>
            <CardContent>
                {rows.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{empty}</p>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b text-left text-muted-foreground">
                                {headings.map((heading) => (
                                    <th key={heading} className="py-1.5 pr-3 font-medium">
                                        {heading}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, index) => (
                                <tr key={index} className="border-b last:border-0">
                                    {row.map((cell, cellIndex) => (
                                        <td key={cellIndex} className="py-1.5 pr-3 align-top">
                                            {cell}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </CardContent>
        </Card>
    );
}
