/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import type { MutationStatus } from "@tanstack/react-query";

import { isOwnVersion, nextSaveVersion } from "@/client/i3-audit-answers";
import { trpcErrorCode } from "@/components/errors/describe-error";
import { I3Audit_Form } from "@/components/i3-audit/i3-audit-form";
import { SaveStatusIndicator } from "@/components/ui/save-status-indicator";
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

/** For the caller, once a refused save or submit has put newer answers in the cache. */
export function toastAnswersReplaced() {
    const message = "This audit was changed somewhere else. Showing the latest answers.";
    toast.info(message, { id: message });
}

/** An edit to the form: its answers after it, and when the answers it's based on were saved. */
type Edit = { response: I3AuditResponse; savedAt: Date };

/**
 * The I3 audit form an equipment officer fills in for a member, saving as they go. The caller owns
 * the two mutations and reports their errors.
 *
 * It starts from the answers it's mounted with, so key it (and the mutations) on `useVisitKey()`.
 * Leaving the page sends a save still waiting to go, so a return starts from it. Newer answers from
 * somewhere else replace the form's when nothing in it is unsaved, or once a save is refused because
 * of them.
 *
 * @param version The version of `answers`.
 * @param save Saves the answers, putting them in the cache with their version as they're sent, and
 * rejecting if that fails. If it's refused, it must refetch the form before it rejects.
 * @param submit Submits the answers, rejecting if that fails. A CONFLICT must refetch the form first.
 * @param submitting Stays true after a success, until the caller has navigated away.
 */
export function D4HI3Module_OfficerAudit_Form({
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
}: {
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
}) {
    /** What the form started from. */
    const [start, setStart] = useState({ answers, savedAt: version.savedAt });
    const [unsaved, setUnsaved] = useState(false);
    const latest = useRef<Edit>(null);

    // Newer answers from somewhere else. This form's own saves come back here too.
    if (!unsaved && !submitting && !isOwnVersion(version) && version.savedAt > start.savedAt) {
        setStart({ answers, savedAt: version.savedAt });
    }

    async function sendSave(edit: Edit) {
        try {
            await save(toResponseData(edit.response), nextSaveVersion(edit.savedAt));
            if (latest.current === edit) setUnsaved(false);
        } catch (error) {
            if (trpcErrorCode(error) === "CONFLICT") dropEdits(edit);
        }
    }

    /** An edit was refused: let the newer answers in, unless the form already shows them. */
    function dropEdits({ savedAt }: Edit) {
        if (latest.current?.savedAt !== savedAt) return;
        cancel();
        resetSave();
        setUnsaved(false);
    }

    const { handleChange, cancel, flush } = useDebouncedAutosave<Edit>({
        save: (edit) => void sendSave(edit),
        status: saveStatus,
        reset: resetSave,
        flushOnUnmount: true,
    });
    useOnPageHide(() => flush());

    async function handleSubmit(response: I3AuditResponse) {
        if (submitting) return;
        // Drop a save still waiting to go: the submit carries the same answers.
        cancel();
        const edit = { response, savedAt: start.savedAt };
        latest.current = edit;
        setUnsaved(true);
        try {
            await submit(toResponseData(response), nextSaveVersion(edit.savedAt));
        } catch (error) {
            if (trpcErrorCode(error) === "CONFLICT") dropEdits(edit);
            // Save what the submit carried and anything changed since, even if the officer has left
            // the page. If the form is gone, this is refused and refetches it.
            else void sendSave(latest.current);
        }
    }

    return (
        // The sticky bar reaches 1rem past each side, more than the page's padding on a phone: it's
        // clipped at the page's edge, so the form still lines up with the title.
        <div className="-mx-2 overflow-x-clip px-2 md:-mx-4 md:px-4">
            <I3Audit_Form
                key={start.savedAt.getTime()}
                voice="officer"
                notice="Your answers save as you go."
                subject={subject}
                templates={templates}
                heldItems={heldItems}
                initialResponse={start.answers}
                onChange={(response) => {
                    const edit = { response, savedAt: start.savedAt };
                    latest.current = edit;
                    setUnsaved(true);
                    // A save during a submit would be refused once the submit lands.
                    if (!submitting) handleChange(edit);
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
