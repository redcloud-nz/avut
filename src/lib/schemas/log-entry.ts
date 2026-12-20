/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type {
    LogBatch as LogBatchRecord,
    LogEntry as LogEntryRecord,
} from "@/generated/prisma/client";
import { nanoId16 } from "@/lib/id";
import type { ModuleId } from "@/lib/modules";
import { zodNanoId16 } from "@/lib/validation";

export type { LogBatchRecord, LogEntryRecord };

export const LogEntryId = {
    schema: zodNanoId16("LogEntryId expected").brand<"LogEntryId">(),

    create: () => LogEntryId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => LogEntryId.schema.safeParse(value).data ?? null,
} as const;

export type LogEntryId = z.infer<typeof LogEntryId.schema>;

export const LogEntryObjectId = {
    schema: zodNanoId16("LogEntryObjectId expected").brand<"LogEntryObjectId">(),

    create: () => LogEntryObjectId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => LogEntryObjectId.schema.safeParse(value).data ?? null,
} as const;

export type LogEntryObjectId = z.infer<typeof LogEntryObjectId.schema>;

export const LogBatchId = {
    schema: zodNanoId16("LogBatchId expected").brand<"LogBatchId">(),

    create: () => LogBatchId.schema.parse(nanoId16()),
    /** The id, or `null` when `value` isn't one: a malformed route param is `?? notFound()`. */
    parse: (value: string) => LogBatchId.schema.safeParse(value).data ?? null,
} as const;

export type LogBatchId = z.infer<typeof LogBatchId.schema>;

/**
 * Which log a `LogEntry` belongs to.
 *
 * Partly derivable from the entry's foreign keys, but kept explicit so the
 * owner invariant can be guarded on write and the per-scope feeds can be
 * indexed.
 *
 * `modules.ts`'s `ModuleScope` shares these three values and adds `"team"`,
 * which has no log of its own: a team-scope write logs to its organization.
 * The two types remain intentionally separate — a log entry's scope is a fact
 * about where the entry lives (which FK is set, which feed it appears in), not
 * a derived property of the module that produced it. Don't collapse them into
 * one shared type without checking that invariant still holds.
 */
const logScopeValues = ["organization", "user", "system"] as const;

export const LogScope = {
    values: logScopeValues,
    schema: z.enum(logScopeValues),
} as const;

export type LogScope = (typeof logScopeValues)[number];

/**
 * What happened.
 *
 * Declared centrally and closed, so no call site can invent a value. Entries
 * marked DORMANT reach no database today. `Ban`/`Unban`/`Impersonate` are
 * constructed only in `server/auth-hooks/auth-log-hooks.ts`, whose better-auth
 * `databaseHooks` wire was written and then reverted, so nothing calls it.
 * They are kept because the vocabulary is the design, not
 * a census of the current call sites — but a reader should be able to tell
 * which half is live.
 *
 * `Restore` and `Recover` distinguish the two soft-delete return paths: `Restore`
 * is Archived → Active, `Recover` is Deleted (trash) → Active. `Purge` is the permanent removal
 * of a Deleted record from the Rubbish bin, by hand or by the daily auto-purge.
 *
 * `Reopen` undoes an `Approve`: an approved skill check session goes back to Draft so its checks
 * can be changed and approved again.
 */
const logActionValues = [
    "Approve",
    "Archive",
    "Ban",
    "Create",
    "Delete",
    "Impersonate", // DORMANT — reverted databaseHooks wire
    "Move", // skill-package-builder moveSkill
    "Publish",
    "Purge",
    "Recover",
    "Reopen",
    "Restore",
    "Revoke",
    "Run", // a real (non-dry) d4h-nag reminder run, on its D4HNagRule
    "Subscribe",
    "Unban",
    "Unpublish",
    "Unsubscribe",
    "Update",
] as const;

export const LogAction = {
    values: logActionValues,
    schema: z.enum(logActionValues),
} as const;

export type LogAction = (typeof logActionValues)[number];

/**
 * What it happened to.
 *
 * `Account` and `Session` are DORMANT for the same reason as the dormant
 * actions above: they appear only in `server/auth-hooks/auth-log-hooks.ts`, which has no
 * callers. Every other value is written by at least one live call site.
 */
const logObjectTypeValues = [
    "Account", // DORMANT — reverted databaseHooks wire
    "D4HAccessToken",
    "D4HEquipmentItem",
    "D4HNagOptOut",
    "D4HNagRule",
    "D4HTask",
    "FormInstance",
    "I3Audit",
    "I3AuditCampaign",
    "I3AuditRequest",
    "I3Bundle",
    "I3Template",
    "I3TemplateVariant",
    "Organization",
    "OrganizationGroup",
    "OrganizationGroupMembership",
    "OrganizationInvitation",
    "OrganizationMembership",
    "OrganizationNote",
    "OrganizationSettings",
    "Person",
    "Session", // DORMANT — reverted databaseHooks wire
    "Skill",
    "SkillCheckSession",
    "SkillGroup",
    "SkillPackage",
    "Team",
    "TeamMembership",
    "TeamUser",
    "User",
    "UserNote",
    "UserSettings",
] as const;

export const LogObjectType = {
    values: logObjectTypeValues,
    schema: z.enum(logObjectTypeValues),
} as const;

export type LogObjectType = (typeof logObjectTypeValues)[number];

/**
 * How a `LogEntryObject` relates to its entry.
 *
 * Stored as text so adding a value never needs a migration, but typed as a
 * closed union — `recordLogEntry` rejects anything off it. Disambiguation
 * relies on `objectType`, so `"from"` needs no compound tokens: `role: "from"`
 * with `objectType: "SkillPackage"` is unambiguous against the same role with
 * `objectType: "SkillGroup"`.
 *
 * `from` and `to` are the shape for a move: the old and new location. Their
 * users are `moveSkill` in `skill-package-builder-router` and skill-package
 * import, both through `SkillPackages.skillMoveLogRefs`. Every other call site
 * passes `context`, or nothing at all (`recordLogEntry` writes the `primary`
 * row itself).
 */
const logRefRoleValues = ["primary", "context", "from", "to"] as const;

export const LogRefRole = {
    values: logRefRoleValues,
    schema: z.enum(logRefRoleValues),
} as const;

export type LogRefRole = (typeof logRefRoleValues)[number];

/**
 * The subset of `LogRefRole` a caller may ask for on a ref.
 *
 * `primary` is excluded deliberately. `recordLogEntry` writes the primary row itself from
 * the entry's own `objectType`/`objectId`, and `log_entry_objects_primary_unique` allows
 * exactly one per entry — so a ref naming a *different* object as primary is not a
 * mislabelled row, it is a constraint violation that rolls back the business transaction
 * it was composed into, reported as an opaque P2002. Making it unrepresentable is cheaper
 * than diagnosing that.
 *
 * Derived from `LogRefRole` rather than listed again, so adding a role there cannot
 * silently miss this.
 */
const logRefRoleInputSchema = LogRefRole.schema.exclude(["primary"]);

export const LogRefRoleInput = {
    values: logRefRoleInputSchema.options,
    schema: logRefRoleInputSchema,
} as const;

export type LogRefRoleInput = z.infer<typeof logRefRoleInputSchema>;

/**
 * Module attribution, derived rather than stored.
 *
 * A module is a pure function of `objectType`, so a `moduleId` column would be
 * a derived value maintained at ~60 call sites. Deriving means a fix to this
 * map rewrites history — the behaviour we want while the map is young and
 * possibly wrong, and the wrong one once module boundaries are settled. Revisit
 * when a display exists.
 *
 * `Skill`/`SkillGroup`/`SkillPackage` are the one genuine ambiguity: they are
 * authored in `skill-package-builder` and consumed in `skill-track`. They are
 * attributed to where they are mutated, which is where entries originate.
 */
const moduleByObjectType: Record<LogObjectType, ModuleId | null> = {
    Account: null,
    D4HAccessToken: "org-admin",
    D4HEquipmentItem: "d4h-i3",
    D4HNagOptOut: "d4h-nag",
    D4HNagRule: "d4h-nag",
    D4HTask: "d4h-i3",
    // Public form answers (`src/lib/public-forms.ts`) are org admin business. I3 forms also use
    // FormInstance but don't log it; if they start to, this mapping needs a closer look.
    FormInstance: "org-admin",
    I3Audit: "d4h-i3",
    I3AuditCampaign: "d4h-i3",
    I3AuditRequest: "d4h-i3",
    I3Bundle: "d4h-i3",
    I3Template: "d4h-i3",
    I3TemplateVariant: "d4h-i3",
    Organization: "org-admin",
    OrganizationGroup: "system-admin",
    OrganizationGroupMembership: "system-admin",
    OrganizationInvitation: "org-admin",
    OrganizationMembership: "org-admin",
    OrganizationNote: "notes",
    OrganizationSettings: "org-admin",
    Person: "org-admin",
    Session: null,
    Skill: "skill-package-builder",
    SkillCheckSession: "skill-track",
    SkillGroup: "skill-package-builder",
    SkillPackage: "skill-package-builder",
    Team: "org-admin",
    TeamMembership: "org-admin",
    TeamUser: "org-admin",
    User: null,
    UserNote: "user-notes",
    UserSettings: null,
};

/** The module an entry about this kind of object belongs to, or null for account entities. */
export function moduleIdForObjectType(objectType: LogObjectType): ModuleId | null {
    return moduleByObjectType[objectType];
}

/** The object types whose entries make up a module's activity feed. */
export function objectTypesForModule(moduleId: ModuleId): LogObjectType[] {
    return LogObjectType.values.filter((objectType) => moduleByObjectType[objectType] === moduleId);
}
