/*
 *  Copyright (c) 2026 Redcloud Development, Ltd.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type { SkillCheck as SkillCheckRecord } from "@/generated/prisma/client";

import { nanoId16 } from "../id";
import { zodNanoId16 } from "../validation";

import { DateRange } from "./date-range";
import { OrganizationId } from "./organization";
import { OrganizationSettings } from "./organization-settings";
import { PersonId, PersonRef } from "./person";
import { SkillId, SkillRef } from "./skill";
import {
    defaultSkillCheckResultLabel,
    SKILL_CHECK_RESULT_VALUES,
    SkillCheckResultValue,
} from "./skill-check-result";
import { SkillCheckSessionId } from "./skill-check-session";
import { TeamId } from "./team";

export const SkillCheckId = {
    schema: zodNanoId16("SkillCheckId expected").brand<"SkillCheckId">(),

    create: () => SkillCheckId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => SkillCheckId.schema.safeParse(value).data ?? null,
} as const;

export type SkillCheckId = string & z.BRAND<"SkillCheckId">;

export {
    COMPETENT_SKILL_CHECK_RESULTS,
    DEFAULT_SKILL_CHECK_RESULT_LABELS,
    defaultSkillCheckResultLabel,
    isCompetentResult,
    SKILL_CHECK_FAIL_TIERS,
    SKILL_CHECK_PASS_TIERS,
    SKILL_CHECK_RESULT_VALUES,
    SkillCheckResultValue,
} from "./skill-check-result";

export const SkillCheck = {
    schema: z.object({
        id: SkillCheckId.schema,
        organizationId: OrganizationId.schema,
        sessionId: SkillCheckSessionId.schema.nullable(),
        assesseeId: PersonId.schema,
        /** Null once the assessor was purged from the Rubbish bin — see `assessorLabel`. */
        assessorId: PersonId.schema.nullable(),
        /** The purged assessor's name; only set when `assessorId` is null. */
        assessorLabel: z.string().nullable(),
        skillId: SkillId.schema,
        result: SkillCheckResultValue.schema,
        notes: z.string(),
        status: z.enum(["Draft", "Pending", "Include", "Exclude", "Deleted"]),
        /** When the assessment happened: the session's `startsAt`, or a standalone check's creation. */
        checkedAt: z.iso.datetime(),
        /** When an assessor last recorded or removed the check; approval doesn't move it. */
        recordedAt: z.iso.datetime(),
    }),

    fromRecord: (record: SkillCheckRecord) =>
        SkillCheck.schema.parse({
            ...record,
            checkedAt: record.checkedAt.toISOString(),
            recordedAt: record.recordedAt.toISOString(),
        }),
} as const;

export type SkillCheck = z.infer<typeof SkillCheck.schema>;

/**
 * A session's check as `skillCheckSessions.listSessionChecks` returns it: the check with the
 * names of its assessee, skill and assessor, so it describes itself even once they are no longer
 * assigned to the session. `assessorName` falls back as `assessorDisplayName` does.
 */
export const SessionCheck = {
    schema: SkillCheck.schema.extend({
        assesseeName: z.string(),
        skillName: z.string(),
        assessorName: z.string(),
    }),
} as const;

export type SessionCheck = z.infer<typeof SessionCheck.schema>;

/**
 * The filters `skillChecks.searchChecks` takes, each optional: given ones narrow the result, all
 * together. `sessionId: "none"` matches standalone checks (no session). `from`/`to` are calendar
 * days, both inclusive, judged in the viewer's display time zone.
 */
export const CheckSearchFilters = {
    schema: z.object({
        assesseeId: PersonId.schema.optional(),
        assessorId: PersonId.schema.optional(),
        skillId: SkillId.schema.optional(),
        sessionId: z.union([SkillCheckSessionId.schema, z.literal("none")]).optional(),
        result: SkillCheckResultValue.schema.optional(),
        /**
         * Only checks whose assessee has a non-`Deleted` membership in this team (any person
         * status), from any session or none. Set by the team-scope Checks page, not a URL param.
         */
        teamId: TeamId.schema.optional(),
        ...DateRange.schema.shape,
    }),
} as const;

export type CheckSearchFilters = z.infer<typeof CheckSearchFilters.schema>;

/** One page of a check search: `page` is 1-based. */
export const CheckSearchPage = {
    schema: z.object({
        page: z.int().min(1),
        pageSize: z.int().min(1).max(100),
    }),
} as const;

export type CheckSearchPage = z.infer<typeof CheckSearchPage.schema>;

/** A row of a check search: the check with the names of its assessee, assessor, skill and session. */
export const CheckSearchRow = {
    schema: SkillCheck.schema.extend({
        assessee: PersonRef.schema,
        assessor: PersonRef.schema.nullable(),
        skill: SkillRef.schema,
        session: z
            .object({
                id: SkillCheckSessionId.schema,
                name: z.string(),
                teamId: TeamId.schema.nullable(),
            })
            .nullable(),
    }),
} as const;

export type CheckSearchRow = z.infer<typeof CheckSearchRow.schema>;

/** A page of check search rows, and how many checks match the filters across every page. */
export const CheckSearchResult = {
    schema: z.object({
        rows: z.array(CheckSearchRow.schema),
        total: z.int().min(0),
    }),
} as const;

export type CheckSearchResult = z.infer<typeof CheckSearchResult.schema>;

/**
 * How far `listSessionChecks`' cursor lags the server's clock, in milliseconds. A check recorded
 * this long before a read began is assumed to have committed by then (commit delay plus clock
 * skew between server instances stay under it).
 */
export const SESSION_CHECKS_LOOKBACK_MS = 10_000;

/**
 * Display name for a check's assessor: the live person, else the name kept when they were
 * purged from the Rubbish bin.
 */
export function assessorDisplayName(check: {
    assessor: { name: string } | null;
    assessorLabel: string | null;
}): string {
    return check.assessor?.name ?? check.assessorLabel ?? "Deleted person";
}

export const SKILL_CHECK_STATUS_LABELS: Record<string, string> = {
    Draft: "Draft",
    Pending: "Pending review",
    Include: "Approved",
    Exclude: "Excluded",
    Deleted: "Deleted",
};

/** One selectable result value with the org's label for it. */
export type SkillCheckResultOption = { value: SkillCheckResultValue; label: string };

/**
 * The org's enabled result values, in fixed app-wide order, with their configured labels.
 */
export function getEnabledSkillCheckResultOptions(
    settings: OrganizationSettings,
): SkillCheckResultOption[] {
    const results = settings.modules["skill-track"].results;
    return SKILL_CHECK_RESULT_VALUES.filter((value) => results[value].enabled).map((value) => ({
        value,
        label: results[value].label,
    }));
}

/**
 * The org-configured label for a result value, falling back to the default readable name.
 */
export function getSkillCheckResultLabel(
    settings: OrganizationSettings,
    value: SkillCheckResultValue,
): string {
    return (
        settings.modules["skill-track"].results[value]?.label ?? defaultSkillCheckResultLabel(value)
    );
}
