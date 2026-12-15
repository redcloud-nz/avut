/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Single source of truth for AVUT's domain glossary. Backs the `/docs/glossary`
 * page and the `<KeyTerms>` callout doc pages opt into via a `keyTerms`
 * frontmatter array. Plain data — no MDX, no rich content — see
 * https://github.com/redcloud-nz/avut/issues/203 for why.
 */

import type { ModuleId } from "@/lib/modules";

export interface GlossaryEntry {
    slug: string;
    term: string;
    /** Shown inline in `<KeyTerms>`. */
    shortDefinition: string;
    /** Shown on the full glossary page. */
    longDefinition: string;
    /** Optional module badges on the glossary page. */
    modules?: ModuleId[];
    /** Slugs of other entries, rendered as "See also" on the glossary page. */
    relatedTerms?: string[];
}

export const glossaryEntries: readonly GlossaryEntry[] = [
    {
        slug: "organization",
        term: "Organisation",
        shortDefinition:
            "The account boundary in AVUT — people, data, and modules all belong to one.",
        longDefinition:
            "The top-level unit of access in AVUT. Every person, team, and record belongs to one organisation, and the modules an organisation has turned on decide what shows up in its sidebar. A user can belong to more than one organisation and switch between them.",
        relatedTerms: ["module", "role"],
    },
    {
        slug: "module",
        term: "Module",
        shortDefinition: "A self-contained area of the app that an organisation turns on or off.",
        longDefinition:
            "A self-contained area of the app — equipment tracking, skill checks, notes, and so on. Each organisation turns on the modules it needs; only enabled modules appear in its sidebar. The Admin module is the one exception: every organisation always has it.",
        relatedTerms: ["organization"],
    },
    {
        slug: "role",
        term: "Role",
        shortDefinition: "What a user is allowed to do within an organisation.",
        longDefinition:
            "Decides what a signed-in user can do inside an organisation. `owner` (granted and revoked separately from the rest) and `admin` can manage the organisation itself; `member` has everyday access; `i3-editor`, `i3-admin`, `skills-assessor`, `skills-admin`, `skills-author`, and `skills-reporter` grant extra rights scoped to one module each. A member can freely combine any number of these roles.",
        modules: ["org-admin"],
        relatedTerms: ["organization", "user", "person"],
    },
    {
        slug: "user",
        term: "User",
        shortDefinition: "An account that can sign in, and the role it holds.",
        longDefinition:
            "An account that can sign in to AVUT, with a role that decides what it can do in an organisation. A user is distinct from a person: a person record can exist without a user account attached, and one user can belong to several organisations.",
        modules: ["org-admin"],
        relatedTerms: ["person", "role"],
    },
    {
        slug: "person",
        term: "Person",
        shortDefinition:
            "A personnel record for someone in the organisation, with or without a login.",
        longDefinition:
            "A record representing someone in the organisation — a member, volunteer, or contact. A person record can exist on its own, or be linked to a user account that can sign in.",
        relatedTerms: ["user", "role", "team"],
    },
    {
        slug: "team",
        term: "Team",
        shortDefinition: "A grouping of people, used across other modules.",
        longDefinition:
            "A grouping of people within an organisation, referenced by other modules — for example, to scope who a skill session or equipment issue applies to.",
        relatedTerms: ["person"],
    },
    {
        slug: "ppe-template",
        term: "PPE template",
        shortDefinition:
            "A standard set of items a D4H I3 issue is built from, with optional size/config variants.",
        longDefinition:
            "Describes a standard set of items — for example, a set of personal protective equipment (PPE) — that D4H I3 issues are built from. A template can have variants for different sizes or configurations, and can be linked to D4H equipment so issued items stay in step with the D4H inventory.",
        modules: ["d4h-i3"],
        relatedTerms: ["d4h"],
    },
    {
        slug: "skill-package",
        term: "Skill package",
        shortDefinition: "A reusable collection of skill groups and skills that can be assessed.",
        longDefinition:
            "A collection of skill groups and skills that defines what can be assessed. Packages are authored in the Skill Package Builder and published into the Skill Track catalogue, where other organisations can adopt them. Packages aren't versioned — the published package always reflects its current state.",
        modules: ["skill-track", "skill-package-builder"],
        relatedTerms: ["catalogue", "skill", "skill-group", "skill-check"],
    },
    {
        slug: "skill",
        term: "Skill",
        shortDefinition: "A single assessable capability within a skill package.",
        longDefinition:
            "A single assessable capability defined inside a skill package. Skills are organised into skill groups and are what a skill check actually records an outcome against.",
        modules: ["skill-track", "skill-package-builder"],
        relatedTerms: ["skill-group", "skill-package", "skill-check"],
    },
    {
        slug: "skill-group",
        term: "Skill group",
        shortDefinition: "A named grouping of related skills within a skill package.",
        longDefinition:
            "A named grouping of related skills within a skill package, used to organise a package's skills and structure how reports roll checks up.",
        modules: ["skill-track", "skill-package-builder"],
        relatedTerms: ["skill", "skill-package"],
    },
    {
        slug: "skill-check",
        term: "Skill check",
        shortDefinition:
            "A record that a person was assessed on a skill, with an outcome and a date.",
        longDefinition:
            "A single record that a person was assessed on a skill, with an outcome and a date. Checks done together are grouped into a skill check session. Members with the Skills Assessor or Skills Admin role can assess.",
        modules: ["skill-track"],
        relatedTerms: ["skill-package", "skill-check-session", "assessor", "assessee"],
    },
    {
        slug: "skill-check-session",
        term: "Skill check session",
        shortDefinition: "A group of skill checks done together, e.g. on one training day.",
        longDefinition:
            "Groups the skill checks done together — for example, one assessor working through a group of people on a training day. Reports roll a session's checks up into a matrix so gaps are visible at a glance.",
        modules: ["skill-track"],
        relatedTerms: ["skill-check", "assessor"],
    },
    {
        slug: "assessor",
        term: "Assessor",
        shortDefinition: "The person carrying out a skill check on an assessee.",
        longDefinition:
            "The person carrying out a skill check on an assessee. Assessors need the Skills Assessor or Skills Admin role, and a person record linked to their account. One assessor typically records several checks in a single skill check session.",
        modules: ["skill-track"],
        relatedTerms: ["assessee", "skill-check"],
    },
    {
        slug: "assessee",
        term: "Assessee",
        shortDefinition: "The person being assessed in a skill check.",
        longDefinition:
            "The person a skill check is recorded against — the one being assessed by an assessor. An assessee doesn't need an account of their own: any person record in Personnel can be assessed.",
        modules: ["skill-track"],
        relatedTerms: ["assessor", "skill-check"],
    },
    {
        slug: "catalogue",
        term: "Skill package catalogue",
        shortDefinition: "The set of skill packages available to an organisation in Skill Track.",
        longDefinition:
            "The set of skill packages available to an organisation, listed on Skill Track's Packages page: the packages organisations have published from their Skill Package Builder. An organisation subscribes to the packages it wants to assess, and its subscribed skills are listed together on the Skills page.",
        modules: ["skill-track"],
        relatedTerms: ["skill-package"],
    },
    {
        slug: "d4h",
        term: "D4H",
        shortDefinition:
            "An external platform for team/equipment management; AVUT can optionally connect to it.",
        longDefinition:
            "D4H is an external team- and equipment-management platform. An organisation turns the D4H integration on, then each member who uses it adds their own personal D4H access token. That unlocks the D4H module's views of teams, members and equipment, D4H I3's equipment issuing and returns, and teams kept in sync with D4H. D4H integration is optional — without it, D4H-backed screens simply don't appear.",
        relatedTerms: ["ppe-template"],
    },
] as const;

export const glossaryBySlug: ReadonlyMap<string, GlossaryEntry> = new Map(
    glossaryEntries.map((entry) => [entry.slug, entry]),
);

/** All entries sorted A-Z by term, for the flat glossary page. */
export function getGlossaryEntriesSorted(): GlossaryEntry[] {
    return [...glossaryEntries].sort((a, b) => a.term.localeCompare(b.term));
}

/**
 * The entries to show when the modules in `hidden` are flag-hidden.
 *
 * An entry tagged with modules is dropped when every one of them is hidden; an entry with no
 * `modules` always shows. A kept entry loses the badges of its hidden modules, and its
 * `relatedTerms` lose any slug whose entry was dropped (that anchor no longer exists on the page).
 * Pure, so it can be tested without `@/lib/flags`; `getVisibleGlossaryEntries` in
 * `src/server/docs.ts` supplies the hidden set.
 */
export function visibleGlossaryEntries(
    entries: readonly GlossaryEntry[],
    hidden: ReadonlySet<string>,
): GlossaryEntry[] {
    const kept = entries.filter(
        (entry) =>
            !entry.modules ||
            entry.modules.length === 0 ||
            entry.modules.some((moduleId) => !hidden.has(moduleId)),
    );
    const keptSlugs = new Set(kept.map((entry) => entry.slug));
    return kept.map((entry) => ({
        ...entry,
        modules: entry.modules?.filter((moduleId) => !hidden.has(moduleId)),
        relatedTerms: entry.relatedTerms?.filter((slug) => keptSlugs.has(slug)),
    }));
}
