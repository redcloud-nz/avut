/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * Versions of the answers in an officer's I3 audit form, so one that's out of date can't overwrite
 * newer answers. `basedOnCurrent` in `src/server/services/i3-officer-audits.ts` is the server's side.
 */

import { replaceEqualDeep } from "@tanstack/react-query";

import {
    I3AuditSessionId,
    type I3AuditAnswersVersion,
    type I3AuditResponseData,
    type I3AuditSaveVersion,
} from "@/lib/schemas/i3-audit";

type VersionedForm = { answers: I3AuditResponseData; version: I3AuditAnswersVersion };

// Made on first use, so never during a server render.
let sessionId: string | undefined;
let saveCount = 0;

/** The version to send with a save or submit of a form that started from the one saved at `savedAt`. */
export function nextSaveVersion(savedAt: Date): I3AuditSaveVersion {
    sessionId ??= I3AuditSessionId.create();
    return { savedAt, save: { sessionId, number: ++saveCount } };
}

/** Whether the answers came from a save this session sent. */
export function isOwnVersion({ save }: I3AuditAnswersVersion): boolean {
    return save !== null && save.sessionId === sessionId;
}

/** Whether `a` has edits `b` doesn't. This session's own count from when they're sent. */
function isLater(a: I3AuditAnswersVersion, b: I3AuditAnswersVersion): boolean {
    if (a.save && a.save.sessionId === b.save?.sessionId) return a.save.number > b.save.number;
    return a.savedAt > b.savedAt || (+a.savedAt === +b.savedAt && isOwnVersion(a));
}

/**
 * `structuralSharing` for a query that returns an officer's form: new data never replaces the cached
 * answers with older ones, such as what the server had before a save still on its way.
 */
export function keepLatestAnswers(cached: unknown, incoming: unknown): unknown {
    const old = cached as VersionedForm | undefined;
    const next = incoming as VersionedForm;
    return replaceEqualDeep(
        old,
        old && isLater(old.version, next.version)
            ? { ...next, answers: old.answers, version: old.version }
            : next,
    );
}
