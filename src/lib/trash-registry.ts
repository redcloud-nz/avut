/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Route } from "next";
import * as z from "zod";

import { route } from "@/lib/routes";

/**
 * Identifier for an entity type that supports delete/restore-from-trash (#258). Mirrors
 * `src/lib/modules.ts`'s registry shape: a single id-keyed object literal that downstream code
 * derives lists from, rather than a switch statement scattered across call sites.
 */
export type TrashableEntityId =
    | "person"
    | "team"
    | "teamMembership"
    | "i3Template"
    | "i3Bundle"
    | "skillPackage"
    | "skillGroup"
    | "skill"
    | "selfAuditCampaign";

export const TrashableEntityIdSchema = z.enum([
    "person",
    "team",
    "teamMembership",
    "i3Template",
    "i3Bundle",
    "skillPackage",
    "skillGroup",
    "skill",
    "selfAuditCampaign",
] satisfies TrashableEntityId[]);

interface TrashableEntityDef {
    id: TrashableEntityId;
    /** Singular display label, e.g. "Person" / "Team". */
    label: string;
    /**
     * The `LogEntry.objectType` this entity's rows are logged under — used to batch-resolve
     * "deleted on" from `log_entries` rather than a denormalized column.
     */
    objectType:
        | "Person"
        | "Team"
        | "TeamMembership"
        | "I3Template"
        | "I3Bundle"
        | "SkillPackage"
        | "SkillGroup"
        | "Skill"
        | "SelfAuditCampaign";
    /**
     * The permission resource name — restoring or listing a row gates on
     * `{ [permission]: ["delete"] }`. `"systemAdmin"` is for an entity with no org permission
     * resource (Self Audit Campaigns are for system admins only): it gates on the caller being a
     * system admin (`user.role === "admin"`) instead.
     */
    permission: "person" | "team" | "i3Template" | "i3Bundle" | "skillPackage" | "systemAdmin";
    /**
     * Link to the entity's own detail page, or `null` if it isn't addressable by a single id —
     * `SkillGroup`/`Skill`'s detail page is keyed by (packageId, id), not a single id, so the
     * Rubbish bin renders their name as plain text instead of calling this.
     */
    href: ((slug: string, id: string) => Route) | null;
}

export const TrashableEntities = {
    person: {
        id: "person",
        label: "Person",
        objectType: "Person",
        permission: "person",
        href: (slug, id) =>
            route("/orgs/[slug]/admin/personnel/[person_id]", { slug, person_id: id }),
    },
    team: {
        id: "team",
        label: "Team",
        objectType: "Team",
        permission: "team",
        href: (slug, id) => route("/orgs/[slug]/admin/teams/[team_id]", { slug, team_id: id }),
    },
    teamMembership: {
        id: "teamMembership",
        label: "Team Membership",
        objectType: "TeamMembership",
        permission: "team",
        href: (slug, id) =>
            route("/orgs/[slug]/admin/team-memberships/[team_membership_id]", {
                slug,
                team_membership_id: id,
            }),
    },
    i3Template: {
        id: "i3Template",
        label: "I3 Template",
        objectType: "I3Template",
        permission: "i3Template",
        href: (slug, id) =>
            route("/orgs/[slug]/d4h-i3/templates/[template_id]", { slug, template_id: id }),
    },
    i3Bundle: {
        id: "i3Bundle",
        label: "I3 Bundle",
        objectType: "I3Bundle",
        permission: "i3Bundle",
        href: (slug, id) =>
            route("/orgs/[slug]/d4h-i3/bundles/[bundle_id]", { slug, bundle_id: id }),
    },
    skillPackage: {
        id: "skillPackage",
        label: "Skill Package",
        objectType: "SkillPackage",
        permission: "skillPackage",
        href: (slug, id) =>
            route("/orgs/[slug]/skill-package-builder/packages/[package_id]", {
                slug,
                package_id: id,
            }),
    },
    skillGroup: {
        id: "skillGroup",
        label: "Skill Group",
        objectType: "SkillGroup",
        permission: "skillPackage",
        href: null,
    },
    skill: {
        id: "skill",
        label: "Skill",
        objectType: "Skill",
        permission: "skillPackage",
        href: null,
    },
    selfAuditCampaign: {
        id: "selfAuditCampaign",
        label: "Self Audit Campaign",
        objectType: "SelfAuditCampaign",
        permission: "systemAdmin",
        href: (slug, id) =>
            route("/orgs/[slug]/d4h-i3/self-audit-campaigns/[campaign_id]", {
                slug,
                campaign_id: id,
            }),
    },
} satisfies Record<TrashableEntityId, TrashableEntityDef>;

export const trashableEntityList = Object.values(TrashableEntities);
