/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useRef } from "react";

import type { MutationStatus } from "@tanstack/react-query";

import { I3Audit_Form } from "@/components/i3-audit/i3-audit-form";
import { SaveStatusIndicator } from "@/components/ui/save-status-indicator";
import { useDebouncedAutosave } from "@/hooks/use-debounced-autosave";
import { useOnPageHide } from "@/hooks/use-on-page-hide";
import type { I3AuditResponse, I3AuditSubject } from "@/lib/i3-audit-types";
import { toResponseData } from "@/lib/i3-audit-validate";
import type { I3AuditHeldItem, I3AuditResponseData, I3AuditTemplate } from "@/lib/schemas/i3-audit";

/**
 * The I3 audit form an equipment officer fills in for a member, saving as they go. The caller owns
 * the two mutations and reports their errors.
 *
 * The answers are read once, on mount, so key it (and the mutations) on `useVisitKey()`. Leaving the
 * page sends a save still waiting to go, so a return starts from it.
 *
 * @param save Saves the answers, putting them in the cache as they're sent. If it's refused because
 * the form is no longer the officer's, it must refetch the form.
 * @param submit Submits the answers, rejecting if that fails.
 * @param submitting Stays true after a success, until the caller has navigated away.
 */
export function D4HI3Module_OfficerAudit_Form({
    subject,
    templates,
    heldItems,
    answers,
    save,
    saveStatus,
    resetSave,
    submit,
    submitting,
}: {
    subject: Omit<I3AuditSubject, "requestedBy">;
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    answers: I3AuditResponseData;
    save: (answers: I3AuditResponseData) => void;
    saveStatus: MutationStatus;
    resetSave: () => void;
    submit: (answers: I3AuditResponseData) => Promise<unknown>;
    submitting: boolean;
}) {
    const latest = useRef<I3AuditResponse>(answers);

    const { handleChange, cancel, flush } = useDebouncedAutosave<I3AuditResponse>({
        save: (response) => save(toResponseData(response)),
        status: saveStatus,
        reset: resetSave,
        flushOnUnmount: true,
    });
    useOnPageHide(() => flush());

    async function handleSubmit(response: I3AuditResponse) {
        if (submitting) return;
        // Drop a save still waiting to go: the submit carries the same answers.
        cancel();
        latest.current = response;
        try {
            await submit(toResponseData(response));
        } catch {
            // Save what the submit carried and anything changed since, even if the officer has left
            // the page. If the form is no longer theirs, this is refused and refetches it.
            save(toResponseData(latest.current));
        }
    }

    return (
        // The sticky bar reaches 1rem past each side, more than the page's padding on a phone: it's
        // clipped at the page's edge, so the form still lines up with the title.
        <div className="-mx-2 overflow-x-clip px-2 md:-mx-4 md:px-4">
            <I3Audit_Form
                voice="officer"
                notice="Your answers save as you go."
                subject={subject}
                templates={templates}
                heldItems={heldItems}
                initialResponse={answers}
                onChange={(response) => {
                    latest.current = response;
                    // A save during a submit would be refused once the submit lands.
                    if (!submitting) handleChange(response);
                }}
                onSubmit={handleSubmit}
                submitting={submitting}
                footer={
                    <div role="status" aria-live="polite">
                        <SaveStatusIndicator status={submitting ? "idle" : saveStatus} />
                    </div>
                }
            />
        </div>
    );
}
