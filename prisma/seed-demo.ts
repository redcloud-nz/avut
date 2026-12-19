/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * Local development seed: a self-contained demo organisation populated for Skill
 * Track screenshots (session views + currency reports) and day-to-day manual testing.
 *
 *   npm run seed:demo
 *
 * Idempotent — the org is keyed on the slug `demo`; every run deletes it (cascades
 * wipe all its data) plus the `@demo.avut.nz` demo users, then rebuilds from a
 * seeded PRNG so the generated grid is identical each time. Nothing else in the
 * database is touched. Refuses to run against a production-looking database
 * unless `--force` is passed.
 *
 * NOTE: this seed does NOT author its own skill package. It subscribes the demo org
 * to the published packages owned by the `nzrt-sg` organisation, which is how a real
 * org consumes a package. That makes the seed dependent on `nzrt-sg` and its packages
 * already existing in the target database — on a fresh database it fails with a clear
 * error rather than inventing a package. It never writes to `nzrt-sg`.
 *
 * It also reads the newest "What's new" version from `.content-collections/generated`,
 * which `next dev`, `next build` and `next typegen` create — run one of those first in
 * a fresh checkout.
 *
 * The org and its team are linked to the dev-only fake D4H server (`demo` server code,
 * fixtures in `src/lib/demo/d4h/`), whose tokens it stores encrypted with
 * `DB_ENCRYPTION_SECRET` from `.env.local`.
 */

import "dotenv/config";

import { hashPassword } from "better-auth/crypto";
import { addYears } from "date-fns";

import { Prisma } from "@/generated/prisma/client";
import { latestSlot } from "@/lib/d4h-nag-schedule";
import {
    demoD4HEquipmentBrands,
    demoD4HEquipmentKinds,
    demoD4HEquipmentModels,
    DemoD4HKindIds,
    DemoD4HModelIds,
} from "@/lib/demo/d4h/catalogue";
import { demoD4HMembers } from "@/lib/demo/d4h/members";
import {
    DEMO_D4H_ORGANISATION,
    DEMO_D4H_TEAM,
    demoD4HProviderMetadata,
} from "@/lib/demo/d4h/organisation";
import { EMAIL_DOMAIN, emailLocalPart, PERSONNEL_NAMES } from "@/lib/demo/personnel";
// eslint-disable-next-line avut/ids-via-schemas -- the credential Account row has no schema of its own; it mirrors the ID better-auth generates
import { nanoId16 } from "@/lib/id";
import { D4HNagRuleData, D4HNagRuleId } from "@/lib/schemas/d4h-nag";
import { I3Template, I3TemplateId, type I3BrandModelRule } from "@/lib/schemas/i3-template";
import { I3TemplateVariant, I3TemplateVariantId } from "@/lib/schemas/i3-template-variant";
import { OrganizationId } from "@/lib/schemas/organization";
import { OrganizationNoteId } from "@/lib/schemas/organization-note";
import { OrganizationSettings } from "@/lib/schemas/organization-settings";
import { OrganizationUserId } from "@/lib/schemas/organization-user";
import { PersonId } from "@/lib/schemas/person";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";
import { SkillCheckId } from "@/lib/schemas/skill-check";
import { SkillCheckSessionId } from "@/lib/schemas/skill-check-session";
import { SkillPackageSubscriptionId } from "@/lib/schemas/skill-package-subscription";
import { TeamId } from "@/lib/schemas/team";
import { TeamMembershipId } from "@/lib/schemas/team-membership";
import { TeamUserId } from "@/lib/schemas/team-user";
import { UserId } from "@/lib/schemas/user";
import { UserNoteId } from "@/lib/schemas/user-note";
import { getNewestUpdateVersion } from "@/lib/updates";
import { encryptValue } from "@/server/encrypt-value";
import prisma from "@/server/prisma";

const DEMO_SLUG = "demo";
const DEMO_ORG_NAME = "Erehwon CDEM";
const DEMO_TEAM_NAME = "Erehwon Response Team";
/** The team scope root: `/teams/erehwon-response`. */
const DEMO_TEAM_SLUG = "erehwon-response";
const DEMO_OWNER_EMAIL = `owner@${EMAIL_DOMAIN}`;
const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD ?? "erehwon-demo";

/** The organisation whose published packages the demo org subscribes to. */
const PACKAGE_PUBLISHER_SLUG = "nzrt-sg";

/** One session per month, this month back through `SESSION_COUNT - 1` months ago. */
const SESSION_COUNT = 15;

/** Skill groups covered by each monthly session. Coprime with the group count so the
 *  rotation walks every group evenly instead of revisiting a subset. */
const GROUPS_PER_SESSION = 3;

/**
 * Responders who have drifted — indices into `PERSONNEL_NAMES` who stopped turning up
 * `DRIFT_MONTHS` ago and have attended nothing since.
 *
 * Named explicitly rather than left to emerge from the PRNG. Without them the roster is
 * uniformly current: the rotation revisits every group roughly every four months, well
 * inside the 12-month reassessment frequency, so a responder would have to miss the same
 * group three times running to lapse. These five give the currency report whole lapsed
 * rows — legible in a screenshot, and a real case to test filters and reports against.
 */
const DRIFTED_INDICES = [7, 13, 20, 26, 30];

/** How long ago the drifted cohort stopped attending. Longer than the 12-month
 *  frequency on all but four skills would be total dropout; this leaves them partly
 *  current and partly lapsed, which is the more interesting shape. */
const DRIFT_MONTHS = 9;

/** Share of a session's planned skills that never actually get run — the night overruns,
 *  the weather turns, the trainer is short-handed. They stay attached to the session
 *  because they were on the plan, so they read as an uncovered column rather than
 *  vanishing from the record. */
const MISSED_SKILL_RATE = 0.15;

/** Deterministic PRNG (mulberry32) so re-runs produce an identical dataset. */
function makeRng(seed: number) {
    let a = seed;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const rng = makeRng(0x4756_5554);

function pickWeighted<T>(entries: [T, number][]): T {
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    let r = rng() * total;
    for (const [value, weight] of entries) {
        if ((r -= weight) < 0) return value;
    }
    return entries[entries.length - 1][0];
}

function pick<T>(items: T[]): T {
    return items[Math.floor(rng() * items.length)];
}

/** A training night: the 12th of the month, 19:00 local. */
function sessionDate(monthsAgo: number): Date {
    const d = new Date();
    d.setDate(1); // avoid month-overflow when today's date doesn't exist in the target month
    d.setMonth(d.getMonth() - monthsAgo);
    d.setDate(12);
    d.setHours(19, 0, 0, 0);
    return d;
}

// --- Fictional personnel -----------------------------------------------------

/** Indices into `PERSONNEL_NAMES` who assess. One of them runs each session. */
const ASSESSOR_INDICES = [0, 1, 2, 3];

/**
 * The current session's second assessor — the person `assessor@` is linked to, so signing
 * in as that login shows the recording pages' "Also checked by" marker. Two assessors
 * checking the same person and skill is also what puts conflicts on the review page.
 */
const CO_ASSESSOR_NAME = "Aroha Te Whata";

/** The co-assessor takes this many of the current session's attendees through this many of
 *  its skills, at `CO_ASSESSOR_FILL` — a handful of overlaps, not a second full grid. */
const CO_ASSESSOR_ASSESSEES = 3;
const CO_ASSESSOR_SKILLS = 4;
const CO_ASSESSOR_FILL = 0.75;

interface PersonSpec {
    id: string;
    name: string;
    email: string;
    isAssessor: boolean;
    /** Stopped attending `DRIFT_MONTHS` ago — see `DRIFTED_INDICES`. */
    hasDrifted: boolean;
}

function buildPersonnel(): PersonSpec[] {
    return PERSONNEL_NAMES.map((name, i) => ({
        id: PersonId.create(),
        name,
        email: `${emailLocalPart(name)}@${EMAIL_DOMAIN}`,
        isAssessor: ASSESSOR_INDICES.includes(i),
        hasDrifted: DRIFTED_INDICES.includes(i),
    }));
}

// --- Seed steps ------------------------------------------------------------

function assertSafeTarget() {
    const raw = process.env.POSTGRES_PRISMA_URL ?? process.env.DATABASE_URL ?? "";
    let host = raw;
    try {
        host = new URL(raw).host;
    } catch {
        /* keep raw */
    }
    const local = /^(localhost|127\.0\.0\.1|host\.docker\.internal|db|postgres)(:\d+)?$/.test(host);
    const forced = process.argv.includes("--force");
    if (!local && !forced) {
        throw new Error(
            `Refusing to seed a non-local database (host: ${host || "unknown"}). ` +
                `Re-run with --force if you are certain.`,
        );
    }
    console.log(`Seeding demo org into database host: ${host || "unknown"}`);
}

async function wipe() {
    const existing = await prisma.organization.findUnique({
        where: { slug: DEMO_SLUG },
        select: { id: true },
    });
    if (existing) {
        await prisma.organization.delete({ where: { id: existing.id } });
        console.log("  removed existing demo org");
    }
    const { count } = await prisma.user.deleteMany({
        where: { email: { endsWith: `@${EMAIL_DOMAIN}` } },
    });
    if (count) console.log(`  removed ${count} existing demo user(s)`);
}

/**
 * Create the demo org and its settings. `d4hTokenId` is the org's demo D4H token, which
 * `linkD4H` creates once the logins exist; the settings only hold its id.
 */
async function createOrg(d4hTokenId: string): Promise<string> {
    const organizationId = OrganizationId.create();
    const settings = OrganizationSettings.default();
    settings.modules["skill-track"].enabled = true;
    settings.modules.notes.enabled = true;
    settings.integrations.d4h.enabled = true;
    settings.integrations.d4h.syncToken = d4hTokenId;
    settings.modules.d4h.enabled = true;
    settings.modules["d4h-i3"].enabled = true;
    settings.modules["d4h-nag"].enabled = true;
    settings.modules["d4h-nag"].d4hTokenId = d4hTokenId;

    const configRows = Object.entries(OrganizationSettings.flatten(settings)).map(
        ([key, value]) => ({
            organizationId,
            key,
            value: value as Prisma.InputJsonValue,
        }),
    );

    await prisma.$transaction([
        prisma.organization.create({
            data: {
                id: organizationId,
                name: DEMO_ORG_NAME,
                slug: DEMO_SLUG,
                createdAt: sessionDate(SESSION_COUNT),
            },
        }),
        ...configRows.map((data) => prisma.organizationConfig.create({ data })),
    ]);
    console.log(`  org ${DEMO_ORG_NAME} (/orgs/${DEMO_SLUG})`);
    return organizationId;
}

async function createUsers(
    organizationId: string,
    personnel: PersonSpec[],
): Promise<Map<string, string>> {
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const byName = new Map(personnel.map((p) => [p.name, p.id]));

    async function createLogin(email: string, name: string) {
        const userId = UserId.create();
        const now = new Date();
        await prisma.user.create({
            data: {
                id: userId,
                name,
                email,
                emailVerified: true,
                // As a real sign-up does (`auth.ts`): no "What's new" dialog over every shot.
                lastSeenUpdatesVersion: getNewestUpdateVersion(),
                createdAt: now,
                updatedAt: now,
                accounts: {
                    create: {
                        id: nanoId16(),
                        accountId: userId,
                        providerId: "credential",
                        password: passwordHash,
                        createdAt: now,
                        updatedAt: now,
                    },
                },
            },
        });
        return userId;
    }

    const logins: { email: string; name: string; role: string; personName: string | null }[] = [
        {
            email: DEMO_OWNER_EMAIL,
            name: "Demo Owner",
            // `owner` alone has no I3 permissions; the demo org's D4H I3 pages need them.
            role: "owner,i3-admin",
            personName: "Harriet Blackwood",
        },
        {
            email: `assessor@${EMAIL_DOMAIN}`,
            name: "Demo Assessor",
            role: "skills-assessor",
            personName: "Aroha Te Whata",
        },
        {
            // Approves sessions: the review page's only fully interactive view.
            email: `skillsadmin@${EMAIL_DOMAIN}`,
            name: "Demo Skills Admin",
            role: "skills-admin",
            personName: "Lukas Brandt",
        },
        {
            // A member who IS on the roster — the "my own skills" case.
            email: `responder@${EMAIL_DOMAIN}`,
            name: "Demo Responder",
            role: "member",
            personName: "Toby Winslow",
        },
        {
            // A member with no Person record — the user-vs-person edge case.
            email: `member@${EMAIL_DOMAIN}`,
            name: "Demo Member",
            role: "member",
            personName: null,
        },
    ];

    const userIdByEmail = new Map<string, string>();
    for (const login of logins) {
        const userId = await createLogin(login.email, login.name);
        userIdByEmail.set(login.email, userId);
        await prisma.organizationUser.create({
            data: {
                id: OrganizationUserId.create(),
                organizationId,
                userId,
                role: login.role,
                personId: login.personName ? (byName.get(login.personName) ?? null) : null,
                createdAt: new Date(),
            },
        });
        const linked = login.personName ? ` -> ${login.personName}` : " (no person record)";
        console.log(`  login ${login.email} (${login.role})${linked} — password: ${DEMO_PASSWORD}`);
    }
    return userIdByEmail;
}

interface SeedTeam {
    id: string;
    /** `membershipIds[i]` is `personnel[i]`'s membership. */
    membershipIds: string[];
}

async function createPeopleAndTeam(
    organizationId: string,
    personnel: PersonSpec[],
): Promise<SeedTeam> {
    await prisma.person.createMany({
        data: personnel.map((p) => ({
            id: p.id,
            organizationId,
            name: p.name,
            email: p.email,
            tags: p.isAssessor ? ["assessor"] : [],
        })),
    });

    const teamId = TeamId.create();
    await prisma.team.create({
        data: {
            id: teamId,
            organizationId,
            name: DEMO_TEAM_NAME,
            slug: DEMO_TEAM_SLUG,
            description: "Erehwon's volunteer response team.",
        },
    });

    const membershipIds = personnel.map(() => TeamMembershipId.create());
    await prisma.teamMembership.createMany({
        data: personnel.map((p, i) => ({
            id: membershipIds[i],
            organizationId,
            teamId,
            personId: p.id,
        })),
    });
    console.log(
        `  ${personnel.length} personnel, all in team "${DEMO_TEAM_NAME}" (/teams/${DEMO_TEAM_SLUG})`,
    );
    return { id: teamId, membershipIds };
}

/** The demo tokens' value. Not a secret: the fake D4H server accepts any token. */
const DEMO_D4H_TOKEN_VALUE = "demo-token";

/**
 * Link the demo org and team to the fake D4H server (`src/server/d4h-api/demo/`): an org token
 * and a personal token for owner@, both on the `demo` server, then the org and team links and a
 * D4H membership per person. Every cached field comes from the fixtures, so the cards agree with
 * what the fake answers.
 */
async function linkD4H(
    organizationId: string,
    orgTokenId: string,
    team: SeedTeam,
    userIdByEmail: Map<string, string>,
) {
    const secret = process.env.DB_ENCRYPTION_SECRET;
    if (!secret) {
        throw new Error("DB_ENCRYPTION_SECRET is not set; the demo D4H tokens can't be stored.");
    }
    const ownerUserId = userIdByEmail.get(DEMO_OWNER_EMAIL)!;
    const now = new Date();

    const tokenData = {
        provider: "D4H",
        organizationId,
        access: "ReadWrite",
        // What the access-token router stores after a whoami answers 200.
        status: "OK",
        expiresAt: addYears(now, 10),
        metadata: demoD4HProviderMetadata() as Prisma.InputJsonValue,
    } as const;
    await prisma.providerCredential.createMany({
        data: [
            {
                ...tokenData,
                id: orgTokenId,
                userId: null,
                label: "Demo D4H",
                token: encryptValue(DEMO_D4H_TOKEN_VALUE, secret),
            },
            {
                ...tokenData,
                id: ProviderCredentialId.create(),
                userId: ownerUserId,
                label: "Personal token for Demo Owner",
                token: encryptValue(DEMO_D4H_TOKEN_VALUE, secret),
            },
        ],
    });

    await prisma.organization_D4H.create({
        data: {
            organizationId,
            serverCode: "demo",
            d4hOrganisationId: DEMO_D4H_ORGANISATION.id,
            d4hOrganisationName: DEMO_D4H_ORGANISATION.title,
            d4hTimezone: DEMO_D4H_ORGANISATION.timezone,
            d4hCurrency: DEMO_D4H_ORGANISATION.currency,
            d4hReportingStartDay: DEMO_D4H_ORGANISATION.reportingStartDay,
            d4hReportingStartMonth: DEMO_D4H_ORGANISATION.reportingStartMonth,
            syncTokenId: orgTokenId,
            lastSyncedAt: now,
        },
    });

    await prisma.team_D4H.create({
        data: {
            teamId: team.id,
            d4hTeamId: DEMO_D4H_TEAM.id,
            d4hTeamName: DEMO_D4H_TEAM.title,
            d4hServerCode: "demo",
            d4hOrganisationId: DEMO_D4H_ORGANISATION.id,
            d4hTimezone: DEMO_D4H_TEAM.timezone,
            linkTokenId: orgTokenId,
            lastSyncedAt: now,
        },
    });

    // `demoD4HMembers[i]` is `PERSONNEL_NAMES[i]`, the same order as the memberships. A RETIRED
    // member stays unlinked: sync reads only OPERATIONAL + NON_OPERATIONAL members, so a real link
    // never links one, and a linked one would show as "archive" in the first sync preview.
    await prisma.teamMembership_D4H.createMany({
        data: team.membershipIds.flatMap((teamMembershipId, i) => {
            const member = demoD4HMembers[i];
            if (member.status === "RETIRED") return [];
            return [
                {
                    teamMembershipId,
                    d4hMemberId: member.id,
                    d4hStatus: member.status,
                    d4hPosition: member.position,
                    d4hRef: member.ref,
                    d4hRoleId: member.role.id,
                },
            ];
        }),
    });

    // Every demo login gets team access. Since #670 `skills-assessor` and `member` can't open the
    // org, so for assessor@, responder@ and member@ the team space is the only way in; owner@ and
    // skillsadmin@ need it for the team-scope pages (recording views, team D4H pages).
    await prisma.teamUser.createMany({
        data: [...userIdByEmail.values()].map((userId) => ({
            id: TeamUserId.create(),
            organizationId,
            teamId: team.id,
            userId,
        })),
    });

    console.log(
        `  D4H (fake "demo" server): org token "Demo D4H" + personal token for ${DEMO_OWNER_EMAIL}; ` +
            `org linked to "${DEMO_D4H_ORGANISATION.title}" (${DEMO_D4H_ORGANISATION.id}), ` +
            `team to "${DEMO_D4H_TEAM.title}" (${DEMO_D4H_TEAM.id}), ` +
            `${demoD4HMembers.filter((m) => m.status !== "RETIRED").length} D4H memberships (retired members stay unlinked); every demo login granted team access`,
    );
}

const kindById = new Map(demoD4HEquipmentKinds.map((kind) => [kind.id, kind]));
const brandById = new Map(demoD4HEquipmentBrands.map((brand) => [brand.id, brand]));
const modelById = new Map(demoD4HEquipmentModels.map((model) => [model.id, model]));

/** The variant's D4H brand and model, from the fixture model and its brand. */
function variantD4H(modelId: number) {
    const model = modelById.get(modelId)!;
    const brand = brandById.get(model.brand.id)!;
    return {
        brandId: brand.id,
        brandTitle: brand.title,
        modelId: model.id,
        modelTitle: model.title,
    };
}

/**
 * The demo I3 templates, each on a team-owned fixture kind so the Issue form offers it for the
 * demo team. `variants` hold fixture models.
 */
const I3_TEMPLATES: {
    name: string;
    description: string;
    kindId: number;
    requireSN: boolean;
    brandModelRule: I3BrandModelRule;
    variants: { name: string; size: string | null; modelId: number | null }[];
}[] = [
    {
        name: "Helmet",
        description: "Rescue helmet, issued to every operational member.",
        kindId: DemoD4HKindIds.helmet,
        requireSN: false,
        brandModelRule: "Optional",
        variants: [
            { name: "Vertex Best (M)", size: "M", modelId: DemoD4HModelIds.vertexBest },
            { name: "Vertex Best (L)", size: "L", modelId: DemoD4HModelIds.vertexBest },
        ],
    },
    {
        name: "Headlamp",
        description: "Head torch for night operations.",
        kindId: DemoD4HKindIds.headlamp,
        requireSN: false,
        brandModelRule: "Required",
        variants: [{ name: "Tikka", size: null, modelId: DemoD4HModelIds.tikka }],
    },
    {
        name: "Hi-Vis Vest",
        description: "Team hi-vis vest.",
        kindId: DemoD4HKindIds.hiVisVest,
        requireSN: false,
        brandModelRule: "None",
        variants: [],
    },
    {
        name: "Handheld Radio",
        description: "Personal radio, tracked by serial number.",
        kindId: DemoD4HKindIds.radio,
        requireSN: true,
        brandModelRule: "Required",
        variants: [{ name: "DP4400e", size: null, modelId: DemoD4HModelIds.dp4400e }],
    },
    {
        name: "First Aid Kit",
        description: "Personal first aid kit.",
        kindId: DemoD4HKindIds.firstAidKit,
        requireSN: false,
        brandModelRule: "Optional",
        variants: [{ name: "Workplace Kit", size: null, modelId: DemoD4HModelIds.workplaceKit }],
    },
];

/**
 * The I3 templates and their variants, built as the I3 router's `createTemplate` and
 * `createTemplateVariant` build them, with their D4H category, kind, brand and model from the
 * fixture catalogue.
 */
async function createI3Templates(organizationId: string) {
    let variantCount = 0;
    for (const spec of I3_TEMPLATES) {
        const kind = kindById.get(spec.kindId)!;
        const create = I3Template.modifiableSchema.parse({
            name: spec.name,
            description: spec.description,
            d4h: {
                categoryId: kind.category.id,
                categoryTitle: kind.category.title,
                kindId: kind.id,
                kindTitle: kind.title,
                outputRefFormat: "{{team.prefix}} {{kind.title}} {{member.ref}}",
                requireSN: spec.requireSN,
                brandModelRule: spec.brandModelRule,
            },
        });
        const templateId = I3TemplateId.create();
        await prisma.i3Template.create({
            data: {
                id: templateId,
                organizationId,
                name: create.name,
                description: create.description,
                d4h: create.d4h ? { create: { ...create.d4h } } : undefined,
            },
        });

        for (const variant of spec.variants) {
            const variantCreate = I3TemplateVariant.modifiableSchema.parse({
                name: variant.name,
                size: variant.size,
                d4h: variant.modelId == null ? null : variantD4H(variant.modelId),
            });
            await prisma.i3TemplateVariant.create({
                data: {
                    id: I3TemplateVariantId.create(),
                    templateId,
                    name: variantCreate.name,
                    size: variantCreate.size,
                    d4h: variantCreate.d4h ? { create: { ...variantCreate.d4h } } : undefined,
                },
            });
            variantCount++;
        }
    }
    console.log(`  ${I3_TEMPLATES.length} I3 templates, ${variantCount} variants`);
}

/**
 * Attendance reminder rules for the demo team. The fake places the next `REQUESTED` exercise
 * (EX-06) on day +3 at 18:30 from whenever it's asked, so it's at most ~91 hours away from any
 * run: both look-aheads reach it on whichever weekday the rule fires.
 */
const NAG_RULES = [
    {
        weekday: 1, // Monday
        hour: 9,
        lookAheadHours: 168,
        message: "Please confirm whether you can make this week's exercises.",
        enabled: true,
    },
    {
        weekday: 4, // Thursday
        hour: 18,
        lookAheadHours: 96,
        message: "",
        enabled: true,
    },
];

/**
 * The D4H Nag rules, built as `D4HNag.createRule` builds them: `lastScheduledFor` starts at the
 * rule's latest slot, so a slot that has already passed never fires.
 */
async function createNagRules(organizationId: string, teamId: string, ownerUserId: string) {
    const timeZone = OrganizationSettings.default().general.timeZone;
    const now = new Date();
    await prisma.d4HNagRule.createMany({
        data: NAG_RULES.map((spec) => {
            const rule = D4HNagRuleData.createSchema.parse({ ...spec, teamId });
            return {
                id: D4HNagRuleId.create(),
                organizationId,
                teamId,
                weekday: rule.weekday,
                hour: rule.hour,
                lookAheadHours: rule.lookAheadHours,
                message: rule.message,
                enabled: rule.enabled,
                lastScheduledFor: latestSlot(rule, timeZone, now),
                createdById: ownerUserId,
            };
        }),
    });
    console.log(`  ${NAG_RULES.length} D4H Nag rules for "${DEMO_TEAM_NAME}"`);
}

interface SeedSkillGroup {
    id: string;
    name: string;
    packageName: string;
    skillIds: string[];
}

/**
 * Subscribe the demo org to every published package owned by `nzrt-sg`, and return
 * that catalogue's groups (each with its active skills) in package/sequence order.
 */
async function subscribeToPackages(organizationId: string): Promise<SeedSkillGroup[]> {
    const publisher = await prisma.organization.findUnique({
        where: { slug: PACKAGE_PUBLISHER_SLUG },
        select: { id: true, name: true },
    });
    if (!publisher) {
        throw new Error(
            `This seed subscribes the demo org to the published skill packages owned by ` +
                `"${PACKAGE_PUBLISHER_SLUG}", but no organisation with that slug exists in this ` +
                `database. Restore or create it before seeding.`,
        );
    }

    const packages = await prisma.skillPackage.findMany({
        where: { organizationId: publisher.id, published: true, status: "Active" },
        select: {
            id: true,
            name: true,
            groups: {
                where: { status: "Active" },
                select: {
                    id: true,
                    name: true,
                    sequence: true,
                    skills: {
                        where: { status: "Active" },
                        select: { id: true },
                        orderBy: { sequence: "asc" },
                    },
                },
                orderBy: { sequence: "asc" },
            },
        },
        orderBy: { name: "asc" },
    });
    if (packages.length === 0) {
        throw new Error(
            `Organisation "${publisher.name}" (${PACKAGE_PUBLISHER_SLUG}) has no published, ` +
                `active skill packages to subscribe to.`,
        );
    }

    await prisma.skillPackageSubscription.createMany({
        data: packages.map((pkg) => ({
            id: SkillPackageSubscriptionId.create(),
            organizationId,
            skillPackageId: pkg.id,
        })),
    });

    const groups: SeedSkillGroup[] = [];
    for (const pkg of packages) {
        for (const group of pkg.groups) {
            if (group.skills.length === 0) continue;
            groups.push({
                id: group.id,
                name: group.name,
                packageName: pkg.name,
                skillIds: group.skills.map((s) => s.id),
            });
        }
    }

    const skillCount = groups.reduce((n, g) => n + g.skillIds.length, 0);
    console.log(
        `  subscribed to ${packages.length} package(s) from ${publisher.name}: ` +
            `${packages.map((p) => p.name).join(", ")} — ${groups.length} groups, ${skillCount} skills`,
    );
    return groups;
}

const RESULT_WEIGHTS: [Prisma.SkillCheckCreateManyInput["result"], number][] = [
    ["Pass", 45],
    ["StrongPass", 28],
    ["NotTaught", 15],
    ["Fail", 12],
];

/** Short assessor remarks, attached only to checks that did not pass. */
const FAIL_NOTES = [
    "Ran out of time on the night — rebook.",
    "Sequence correct, needs to be quicker under load.",
    "Not covered this session.",
    "Close. Reassess at the next training night.",
    "Needs a refresher before signing off.",
];

async function createSessions(
    organizationId: string,
    personnel: PersonSpec[],
    groups: SeedSkillGroup[],
) {
    const assessorPool = personnel.filter((p) => p.isAssessor);

    let totalChecks = 0;

    for (let i = 0; i < SESSION_COUNT; i++) {
        // Oldest first, so session numbers read chronologically.
        const monthsAgo = SESSION_COUNT - 1 - i;
        const when = sessionDate(monthsAgo);
        const isCurrent = monthsAgo === 0;

        // One assessor per session, rotating through the pool. The current session, still a
        // draft, has a second one (see `CO_ASSESSOR_NAME`).
        const assessor = assessorPool[i % assessorPool.length];
        const coAssessor = isCurrent
            ? (assessorPool.find((p) => p.name === CO_ASSESSOR_NAME && p.id !== assessor.id) ??
              assessorPool[(i + 1) % assessorPool.length])
            : null;

        // Rotate a fixed-size window of groups. GROUPS_PER_SESSION is coprime with 13
        // groups today, so the window walks the whole catalogue evenly.
        const sessionGroups = Array.from(
            { length: GROUPS_PER_SESSION },
            (_, k) => groups[(i * GROUPS_PER_SESSION + k) % groups.length],
        );
        const plannedSkillIds = [...new Set(sessionGroups.flatMap((g) => g.skillIds))];

        // A few planned skills never get run. They stay on the session (below), so the
        // session view shows them uncovered rather than pretending they weren't planned.
        const assessedSkillIds = plannedSkillIds.filter(() => rng() >= MISSED_SKILL_RATE);
        // Guard the degenerate draw — a session that assessed nothing at all isn't useful.
        if (assessedSkillIds.length === 0) assessedSkillIds.push(plannedSkillIds[0]);
        const missedCount = plannedSkillIds.length - assessedSkillIds.length;

        // Not everyone makes every training night, and the assessors don't assess themselves.
        // The drifted cohort stops appearing once the session is inside their drift window.
        const eligible = personnel.filter(
            (p) =>
                p.id !== assessor.id &&
                p.id !== coAssessor?.id &&
                !(p.hasDrifted && monthsAgo < DRIFT_MONTHS),
        );
        const attendanceRate = 0.6 + rng() * 0.25;
        const assessees = eligible.filter(() => rng() < attendanceRate);

        const name = `${when.toLocaleString("en-NZ", { month: "long" })} ${when.getFullYear()} Training Night`;

        const sessionId = SkillCheckSessionId.create();
        await prisma.skillCheckSession.create({
            data: {
                id: sessionId,
                organizationId,
                name,
                sessionNumber: i + 1,
                // Past nights are approved; the current one is still being recorded.
                status: isCurrent ? "Draft" : "Include",
                startsAt: when,
                endsAt: isCurrent ? null : new Date(when.getTime() + 3 * 60 * 60 * 1000),
                // Nullable in the DB, but the app's Zod schema requires a string.
                notes: isCurrent ? "" : `Covered ${sessionGroups.map((g) => g.name).join(", ")}.`,
                assessees: { connect: assessees.map((p) => ({ id: p.id })) },
                assessors: {
                    connect: [assessor, ...(coAssessor ? [coAssessor] : [])].map((p) => ({
                        id: p.id,
                    })),
                },
                skills: { connect: plannedSkillIds.map((id) => ({ id })) },
            },
        });

        // A finished night is nearly complete; the current one is still being filled in —
        // that partial grid is the in-progress hero shot.
        const fillRatio = isCurrent ? 0.55 : 0.9 + rng() * 0.1;

        const checks: Prisma.SkillCheckCreateManyInput[] = [];
        for (const assessee of assessees) {
            for (const skillId of assessedSkillIds) {
                if (rng() > fillRatio) continue;
                const result = pickWeighted(RESULT_WEIGHTS);
                checks.push({
                    id: SkillCheckId.create(),
                    organizationId,
                    sessionId,
                    assesseeId: assessee.id,
                    assessorId: assessor.id,
                    skillId,
                    result,
                    notes: result === "Pass" || result === "StrongPass" ? "" : pick(FAIL_NOTES),
                    status: isCurrent ? "Draft" : "Include",
                    checkedAt: when,
                    recordedAt: when,
                });
            }
        }

        // The co-assessor's checks. Where the main assessor also checked the pair, the review
        // page shows a conflict to resolve before the session can be approved.
        if (coAssessor) {
            for (const assessee of assessees.slice(0, CO_ASSESSOR_ASSESSEES)) {
                for (const skillId of assessedSkillIds.slice(0, CO_ASSESSOR_SKILLS)) {
                    if (rng() > CO_ASSESSOR_FILL) continue;
                    const result = pickWeighted(RESULT_WEIGHTS);
                    checks.push({
                        id: SkillCheckId.create(),
                        organizationId,
                        sessionId,
                        assesseeId: assessee.id,
                        assessorId: coAssessor.id,
                        skillId,
                        result,
                        notes: result === "Pass" || result === "StrongPass" ? "" : pick(FAIL_NOTES),
                        status: "Draft",
                        checkedAt: when,
                        recordedAt: when,
                    });
                }
            }
        }
        await prisma.skillCheck.createMany({ data: checks });
        totalChecks += checks.length;

        console.log(
            `  session ${i + 1}: "${name}" — ${assessees.length} assessees, ` +
                `${plannedSkillIds.length} skills (${missedCount} not covered), ` +
                `${checks.length} checks${isCurrent ? ` (draft, second assessor ${coAssessor?.name})` : ""}`,
        );
    }

    console.log(`  ${SESSION_COUNT} sessions, ${totalChecks} checks total`);
}

/** A few notes, so the Notes list isn't empty. Org notes from two authors, so the owner's
 *  edit-anyone's rights show; a personal note on the owner's own account. */
const ORG_NOTES: { author: string; title: string; content: string; daysAgo: number }[] = [
    {
        author: "owner",
        title: "Training night checklist",
        content: [
            "**Before the night**",
            "",
            "- Book the hall and confirm the key holder",
            "- Check the session's skills and personnel in Skill Track",
            "- Charge the radios",
            "",
            "**On the night**",
            "",
            "- Sign-in sheet at the door",
            "- Brief assessors on the skill groups being covered",
            "- Record results as you go, by person or by skill",
        ].join("\n"),
        daysAgo: 3,
    },
    {
        author: "assessor",
        title: "Light rescue scenario ideas",
        content: [
            "Scenarios for the next light rescue night:",
            "",
            "1. **Collapsed carport** — cribbing and a two-person lift",
            "2. **Stairwell carry** — stretcher work on the back stairs",
            "3. **Night search** — torch-only grid search of the yard",
        ].join("\n"),
        daysAgo: 12,
    },
    {
        author: "owner",
        title: "Equipment shed",
        content:
            "The shed code changes on the first of each month. Ask Harriet for the current code.",
        daysAgo: 40,
    },
];

const USER_NOTES: { title: string; content: string; daysAgo: number }[] = [
    {
        title: "Things to raise at the next meeting",
        content: "- Radio replacements\n- First aid refresher dates\n- Welcome the new intake",
        daysAgo: 2,
    },
];

async function createNotes(organizationId: string, userIdByEmail: Map<string, string>) {
    const userId = (login: string) => userIdByEmail.get(`${login}@${EMAIL_DOMAIN}`)!;
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

    await prisma.organizationNote.createMany({
        data: ORG_NOTES.map((note) => ({
            id: OrganizationNoteId.create(),
            organizationId,
            authorId: userId(note.author),
            title: note.title,
            content: note.content,
            createdAt: daysAgo(note.daysAgo),
            updatedAt: daysAgo(note.daysAgo),
        })),
    });
    await prisma.userNote.createMany({
        data: USER_NOTES.map((note) => ({
            id: UserNoteId.create(),
            userId: userId("owner"),
            title: note.title,
            content: note.content,
            createdAt: daysAgo(note.daysAgo),
            updatedAt: daysAgo(note.daysAgo),
        })),
    });
    console.log(`  ${ORG_NOTES.length} org notes, ${USER_NOTES.length} personal note for owner@`);
}

async function main() {
    assertSafeTarget();
    console.log("Wiping any previous demo data…");
    await wipe();

    console.log("Building demo org…");
    const orgD4HTokenId = ProviderCredentialId.create();
    const organizationId = await createOrg(orgD4HTokenId);

    const personnel = buildPersonnel();
    const team = await createPeopleAndTeam(organizationId, personnel);
    const userIdByEmail = await createUsers(organizationId, personnel);
    await linkD4H(organizationId, orgD4HTokenId, team, userIdByEmail);
    await createI3Templates(organizationId);
    await createNagRules(organizationId, team.id, userIdByEmail.get(DEMO_OWNER_EMAIL)!);

    const groups = await subscribeToPackages(organizationId);
    await createSessions(organizationId, personnel, groups);
    await createNotes(organizationId, userIdByEmail);

    console.log("\nDone. Sign in at /auth/sign-in as one of the demo logins above.");
}

main()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
        console.error(err);
        await prisma.$disconnect();
        process.exit(1);
    });
