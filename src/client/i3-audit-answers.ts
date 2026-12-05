/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useEffect } from "react";
import { toast } from "sonner";

import {
    queryOptions,
    skipToken,
    useQuery,
    useQueryClient,
    type QueryClient,
} from "@tanstack/react-query";

import {
    I3AuditSessionId,
    type I3AuditAnswersVersion,
    type I3AuditResponseData,
    type I3AuditSaveVersion,
} from "@/lib/schemas/i3-audit";

/**
 * An officer's working copy of a form's answers. Every edit, save and submit goes through it,
 * however often the officer leaves the form and comes back, so each save has everything the ones
 * before it had. The server relies on that (`basedOnCurrent` in
 * `src/server/services/i3-officer-audits.ts`).
 */
type WorkingCopy = {
    sessionId: string;
    /** When the answers it started from were saved. */
    startedFrom: Date;
    answers: I3AuditResponseData;
    /** Whether the server might not have `answers`. */
    unsaved: boolean;
    /** How many saves and submits have been sent. */
    sentCount: number;
};

/**
 * Holds one officer's working copy of a form until the app is reloaded. Nothing fetches it, so
 * unlike the form's own query, no refetch or hydration can put older answers in it. Null once it's
 * been dropped.
 */
export const workingCopyQuery = (userId: string | undefined, formId: string) =>
    queryOptions<WorkingCopy | null>({
        // By user: another can sign in without the app being reloaded.
        queryKey: ["i3-audit-working-copy", userId, formId],
        queryFn: skipToken,
        gcTime: Infinity,
    });

/** Whether a version is newer than what a session started from, and not the session's own. */
function isFromElsewhere(
    { save, savedAt }: I3AuditAnswersVersion,
    { sessionId, startedFrom }: Pick<WorkingCopy, "sessionId" | "startedFrom">,
): boolean {
    return save?.sessionId !== sessionId && savedAt > startedFrom;
}

/** The copy, unless the server's version should replace it. */
function currentCopy(copy: WorkingCopy | null | undefined, version: I3AuditAnswersVersion) {
    return copy && (copy.unsaved || !isFromElsewhere(version, copy)) ? copy : null;
}

/**
 * The working copy of an officer's form. It starts from the answers read from the server, and
 * starts again when those are newer ones from somewhere else and nothing is unsaved.
 */
export function useWorkingCopy(
    userId: string | undefined,
    formId: string,
    { answers, version }: { answers: I3AuditResponseData; version: I3AuditAnswersVersion },
) {
    const client = useQueryClient();
    const { queryKey } = workingCopyQuery(userId, formId);
    const { data: stored } = useQuery(workingCopyQuery(userId, formId));
    const copy = currentCopy(stored, version);

    useEffect(() => {
        client.setQueryData(
            workingCopyQuery(userId, formId).queryKey,
            (latest) =>
                currentCopy(latest, version) ?? {
                    sessionId: I3AuditSessionId.create(),
                    startedFrom: version.savedAt,
                    answers,
                    unsaved: false,
                    sentCount: 0,
                },
        );
        // `stored`: one that's dropped is started again.
    }, [client, userId, formId, answers, version, stored]);

    return {
        answers: copy?.answers ?? answers,
        startedFrom: copy?.startedFrom ?? version.savedAt,
        unsaved: copy?.unsaved ?? false,

        edit(edited: I3AuditResponseData) {
            client.setQueryData(
                queryKey,
                (latest) => latest && { ...latest, answers: edited, unsaved: true },
            );
        },

        /** Sends the latest answers, if they're unsaved. They stay unsaved if `write` rejects. */
        async send(
            write: (answers: I3AuditResponseData, version: I3AuditSaveVersion) => Promise<unknown>,
        ) {
            const sent = client.getQueryData(queryKey);
            if (!sent?.unsaved) return;
            const { sessionId, startedFrom } = sent;
            const number = sent.sentCount + 1;
            client.setQueryData(queryKey, { ...sent, sentCount: number });

            await write(sent.answers, { savedAt: startedFrom, save: { sessionId, number } });
            client.setQueryData(queryKey, (latest) =>
                latest?.sessionId === sessionId && latest.answers === sent.answers
                    ? { ...latest, unsaved: false }
                    : latest,
            );
        },
    };
}

/**
 * After a save or submit was refused and the form read again: if another session has changed it,
 * drop the working copy that was sent, so the form shows the latest answers, and say so.
 *
 * @returns whether it had been changed.
 */
export function showChangedElsewhere(
    client: QueryClient,
    { queryKey }: ReturnType<typeof workingCopyQuery>,
    sent: I3AuditSaveVersion,
    latest: I3AuditAnswersVersion,
): boolean {
    const { sessionId } = sent.save;
    if (!isFromElsewhere(latest, { sessionId, startedFrom: sent.savedAt })) return false;
    client.setQueryData(queryKey, (copy) => (copy?.sessionId === sessionId ? null : copy));
    const message = "This audit was changed somewhere else. Showing the latest answers.";
    toast.info(message, { id: message });
    return true;
}
