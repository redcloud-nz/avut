/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useEffect, type ReactNode } from "react";

import type { MutationStatus } from "@tanstack/react-query";

import { useWorkingCopy } from "@/client/i3-audit-answers";
import { I3Audit_Form } from "@/components/i3-audit/i3-audit-form";
import { SaveStatusIndicator } from "@/components/ui/save-status-indicator";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useDebouncedAutosave } from "@/hooks/use-debounced-autosave";
import { useOnPageHide } from "@/hooks/use-on-page-hide";
import type { I3AuditResponse, I3AuditSubject } from "@/lib/i3-audit-types";
import { toResponseData } from "@/lib/i3-audit-validate";
import type {
    I3AuditAnswersVersion,
    I3AuditHeldItem,
    I3AuditResponseData,
    I3AuditSaveVersion,
    I3AuditTemplate,
} from "@/lib/schemas/i3-audit";

/**
 * The I3 audit form an equipment officer fills in for a member, saving as they go. The caller owns
 * the two mutations and reports their errors.
 *
 * It starts from the form's working copy (`useWorkingCopy`) when it mounts, so key it (and the
 * mutations) on `useVisitKey()`. Leaving the page sends a save still waiting to go. Newer answers
 * from somewhere else replace the form's when nothing in it is unsaved, or once a save is refused
 * because of them.
 *
 * @param formId The id of what's being filled in: a campaign's request, or a draft.
 * @param answers The answers as last read from the server, and `version` theirs.
 * @param save Saves the answers, rejecting if that fails. A CONFLICT must refetch the form and call
 * `showChangedElsewhere` before it rejects.
 * @param submit Submits the answers, rejecting in the same way.
 * @param submitting Stays true after a success, until the caller has navigated away.
 * @param actions Buttons for the bar at the bottom, beside the save status.
 */
export function D4HI3Module_OfficerAudit_Form({
    formId,
    subject,
    templates,
    heldItems,
    answers,
    version,
    save,
    saveStatus,
    resetSave,
    submit,
    submitting,
    actions,
}: {
    formId: string;
    subject: Omit<I3AuditSubject, "requestedBy">;
    templates: I3AuditTemplate[];
    heldItems: I3AuditHeldItem[];
    answers: I3AuditResponseData;
    version: I3AuditAnswersVersion;
    save: (answers: I3AuditResponseData, version: I3AuditSaveVersion) => Promise<unknown>;
    saveStatus: MutationStatus;
    resetSave: () => void;
    submit: (answers: I3AuditResponseData, version: I3AuditSaveVersion) => Promise<unknown>;
    submitting: boolean;
    actions?: ReactNode;
}) {
    const copy = useWorkingCopy(useCurrentUser()?.id, formId, { answers, version });

    // A save refused before this copy was started isn't an error in it.
    const startedFrom = copy.startedFrom.getTime();
    useEffect(() => {
        resetSave();
    }, [startedFrom, resetSave]);

    async function sendSave() {
        try {
            await copy.send(save);
        } catch {
            // Reported by the caller. The next save has these answers too.
        }
    }

    const { handleChange, cancel, flush } = useDebouncedAutosave<void>({
        save: () => void sendSave(),
        status: saveStatus,
        reset: resetSave,
        flushOnUnmount: true,
    });
    useOnPageHide(() => flush());

    async function handleSubmit(response: I3AuditResponse) {
        if (submitting) return;
        // Drop a save still waiting to go: the submit carries the same answers.
        cancel();
        copy.edit(toResponseData(response));
        try {
            await copy.send(submit);
        } catch {
            // Save what the submit carried and anything changed since, even if the officer has left
            // the page. If the form is gone, this is refused and refetches it.
            void sendSave();
        }
    }

    return (
        // The sticky bar reaches 1rem past each side, more than the page's padding on a phone: it's
        // clipped at the page's edge, so the form still lines up with the title.
        <div className="-mx-2 overflow-x-clip px-2 md:-mx-4 md:px-4">
            <I3Audit_Form
                key={startedFrom}
                voice="officer"
                notice="Your answers save as you go."
                subject={subject}
                templates={templates}
                heldItems={heldItems}
                initialResponse={copy.answers}
                onChange={(response) => {
                    copy.edit(toResponseData(response));
                    // A save during a submit would be refused once the submit lands.
                    if (!submitting) handleChange();
                }}
                onSubmit={handleSubmit}
                submitting={submitting}
                footer={
                    <>
                        <div role="status" aria-live="polite">
                            <SaveStatusIndicator
                                status={
                                    // Edits that were refused and replaced aren't an error any more.
                                    submitting || (saveStatus === "error" && !copy.unsaved)
                                        ? "idle"
                                        : saveStatus
                                }
                            />
                        </div>
                        {actions}
                    </>
                }
            />
        </div>
    );
}
