/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Content for the /features page: what AVUT does, grouped by the work it helps with rather than
 * by module. Each feature names the module it lives in (for its tag) and, when it's built, the
 * docs page that explains it.
 */

import type { OrganizationModuleId } from "@/lib/modules";

export type FeatureStatus = "available" | "planned";

export interface Feature {
    name: string;
    description: string;
    /** The module it lives in. Left out for a planned feature with no module yet. */
    module?: OrganizationModuleId;
    /** A short line shown under the description, such as what else it needs. */
    note?: string;
    status: FeatureStatus;
    /** Docs slug for the guide, as `docsHref` takes it. Built features only. */
    guide?: string;
}

export interface FeatureGroup {
    id: string;
    title: string;
    intro: string;
    features: Feature[];
}

export const FEATURE_GROUPS: readonly FeatureGroup[] = [
    {
        id: "skills",
        title: "Skills and training",
        intro: "Know who's assessed on what, and when they're due again.",
        features: [
            {
                name: "Assessment sessions",
                description:
                    "Pick the people and skills for a session, record pass or fail person by person or skill by skill, then approve the results.",
                module: "skill-track",
                status: "available",
                guide: "skill-track/sessions",
            },
            {
                name: "Collaborative assessment",
                description:
                    "Several assessors record the same session on their own devices, and each sees the others' results as they go. Where two disagree, the review asks which check to keep.",
                module: "skill-track",
                status: "available",
                guide: "skill-track/sessions#working-with-other-assessors",
            },
            {
                name: "Who's current",
                description:
                    "Matrix, person, team and skill-coverage reports. Expiry follows each skill's reassessment frequency.",
                module: "skill-track",
                status: "available",
                guide: "skill-track/reports",
            },
            {
                name: "One-off checks",
                description:
                    "Record a check outside a session, and search every check your organisation has made.",
                module: "skill-track",
                status: "available",
                guide: "skill-track/checks",
            },
            {
                name: "Skill packages",
                description:
                    "Subscribe to a package another organisation publishes, and choose which of its skills your teams are assessed on.",
                module: "skill-track",
                status: "available",
                guide: "skill-track/packages",
            },
            {
                name: "Writing packages",
                description:
                    "Write packages of grouped skills, keep the history of every change, and publish them for other organisations to use.",
                module: "skill-package-builder",
                status: "available",
                guide: "skill-package-builder",
            },
            {
                name: "Customise expectations by role",
                description:
                    "Tag people with their roles, and set which skills each role needs, so reports show each person against what's expected of them.",
                module: "skill-track",
                status: "planned",
            },
        ],
    },
    {
        id: "equipment",
        title: "Equipment",
        intro: "Who has what, kept in step with your D4H equipment records.",
        features: [
            {
                name: "Issuing items",
                description:
                    "Record the equipment handed to a member, picking each item from your own templates. AVUT creates its records in D4H.",
                module: "d4h-i3",
                status: "available",
                guide: "d4h-i3/issuing",
            },
            {
                name: "Returning items",
                description:
                    "Record the equipment a member hands back. AVUT lists what to retire in D4H, and checks each change once it's made.",
                module: "d4h-i3",
                status: "available",
                guide: "d4h-i3/returning",
            },
            {
                name: "Audits",
                description:
                    "Audit a whole team in a campaign, or one member at a time. Members check the equipment issued to them from an emailed link, with no account needed. Apply the differences to D4H, and download a report of what to order.",
                module: "d4h-i3",
                status: "available",
                guide: "d4h-i3/audits",
            },
            {
                name: "Standard-issue bundles",
                description:
                    "Name what a member should hold, such as a recruit's issue, and see who in a D4H team has each item and who's missing it.",
                module: "d4h-i3",
                status: "available",
                guide: "d4h-i3/bundles",
            },
            {
                name: "Data quality rules",
                description:
                    "Say what each kind of item's D4H record must include, such as a size for uniforms, and which brands and models are right. AVUT points out issued items whose records are incomplete or don't match.",
                module: "d4h-i3",
                status: "planned",
            },
            {
                name: "D4H in AVUT",
                description:
                    "Look up D4H teams, members and equipment without switching tools, edit an item, and work through the changes D4H can't make for you.",
                module: "d4h",
                status: "available",
                guide: "d4h",
            },
        ],
    },
    {
        id: "attendance",
        title: "Attendance",
        intro: "Fewer people to chase before training.",
        features: [
            {
                name: "Attendance reminders",
                description:
                    "Email members who haven't yet answered their invitation to a D4H exercise, on rules and a schedule you set. Every email has an opt-out.",
                module: "d4h-nag",
                status: "available",
                guide: "d4h-nag",
            },
            {
                name: "Shared calendar",
                description: "One calendar across several D4H teams.",
                module: "d4h",
                status: "planned",
            },
        ],
    },
    {
        id: "documents",
        title: "Documents",
        intro: "What your teams need to read, wherever they are.",
        features: [
            {
                name: "Drive",
                description: "Store documents in AVUT, and share them with other teams.",
                status: "planned",
            },
            {
                name: "Field guides",
                description: "Quick reference laid out for a phone, to check in the field.",
                status: "planned",
            },
        ],
    },
    {
        id: "email",
        title: "Email",
        intro: "Addresses that belong to a job, not a person.",
        features: [
            {
                name: "Email aliases",
                description: "Addresses, such as training@, that forward to the people you choose.",
                note: "Needs a separate ForwardEmail subscription.",
                status: "planned",
            },
            {
                name: "Shared mailboxes",
                description: "One inbox that several people read and answer from.",
                note: "Needs a separate ForwardEmail subscription.",
                status: "planned",
            },
        ],
    },
    {
        id: "organisation",
        title: "Your organisation",
        intro: "The people, teams and records the rest is built on.",
        features: [
            {
                name: "Team spaces",
                description:
                    "Give a team its own space in AVUT, open only to the people you give access.",
                module: "org-admin",
                status: "available",
                guide: "getting-started/team-spaces",
            },
            {
                name: "Personnel and teams",
                description:
                    "Your roster, grouped into teams, and kept in sync with D4H if you use it.",
                module: "org-admin",
                status: "available",
                guide: "admin/personnel",
            },
            {
                name: "Notes",
                description:
                    "Shared notes for the organisation, and personal notes only you can see, each with its history.",
                module: "notes",
                status: "available",
                guide: "notes",
            },
            {
                name: "Agent access",
                description:
                    "Connect an AI agent, such as Claude Code, with a personal key. A key can do no more than you can, can be limited to reading, and works only where your organisation allows it. The history shows which key made each change.",
                module: "org-admin",
                status: "planned",
            },
        ],
    },
];
