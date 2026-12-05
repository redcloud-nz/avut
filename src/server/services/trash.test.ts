/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";

import { nanoId16 } from "@/lib/id";
import { FormInstanceId } from "@/lib/schemas/form-instance";
import { I3AuditCampaignId, I3AuditId, I3AuditRequestId } from "@/lib/schemas/i3-audit";
import { I3BundleId } from "@/lib/schemas/i3-bundle";
import { I3TemplateId } from "@/lib/schemas/i3-template";
import { OrganizationId } from "@/lib/schemas/organization";
import { PersonId } from "@/lib/schemas/person";
import { SkillId } from "@/lib/schemas/skill";
import { SkillCheckId } from "@/lib/schemas/skill-check";
import { SkillGroupId } from "@/lib/schemas/skill-group";
import { SkillPackageId } from "@/lib/schemas/skill-package";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { seedI3Audit } from "@/test/i3-audits";
import { createOrganizationMockContext } from "@/test/trpc-helpers";

import { requireCampaignById } from "./i3-audit-campaigns";
import { requireAuditById } from "./i3-audits";
import * as Trash from "./trash";

describe("Trash service", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        user: UserId.create(),
        // Person in the bin who assessed an active person's skill check.
        assessor: PersonId.create(),
        assessee: PersonId.create(),
        activeTeam: TeamId.create(),
        // Package whose skill another org has recorded a check against.
        sharedPkg: SkillPackageId.create(),
        sharedGroup: SkillGroupId.create(),
        sharedSkill: SkillId.create(),
        otherOrgPerson: PersonId.create(),
        // For purgeExpired: expired, not yet expired, and undated.
        expiredTeam: TeamId.create(),
        freshTeam: TeamId.create(),
        undatedTeam: TeamId.create(),
        check: SkillCheckId.create(),
        // A package of this org's own, with a Deleted group and a Deleted skill to purge.
        ownPkg: SkillPackageId.create(),
        binnedGroup: SkillGroupId.create(),
        keptGroup: SkillGroupId.create(),
        binnedSkill: SkillId.create(),
    };

    const db = createMockPrisma();
    const now = new Date("2026-06-01T00:00:00.000Z");
    const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);

    function ctx() {
        return createOrganizationMockContext({
            organizationId: T.org,
            user: { id: T.user },
            prisma: db,
        });
    }

    async function logDelete(objectType: string, objectId: string, timestamp: Date) {
        await db.logEntry.create({
            data: {
                id: nanoId16(),
                scope: "organization",
                organizationId: T.org,
                action: "Delete",
                objectType,
                objectId,
                timestamp,
            },
        });
    }

    beforeAll(async () => {
        for (const id of [T.org, T.otherOrg]) {
            await db.organization.create({
                data: { id, name: id, slug: id, createdAt: new Date() },
            });
        }
        for (const [id, org, name, status] of [
            [T.assessor, T.org, "Ada Assessor", "Deleted"],
            [T.assessee, T.org, "Bo Assessee", "Active"],
            [T.otherOrgPerson, T.otherOrg, "Cy Elsewhere", "Active"],
        ] as const) {
            await db.person.create({
                data: {
                    id,
                    organizationId: org,
                    name,
                    email: `${id}@example.com`,
                    tags: [],
                    properties: {},
                    status,
                },
            });
        }
        for (const [id, status] of [
            [T.activeTeam, "Active"],
            [T.expiredTeam, "Deleted"],
            [T.freshTeam, "Deleted"],
            [T.undatedTeam, "Deleted"],
        ] as const) {
            await db.team.create({
                data: { id, organizationId: T.org, name: id, tags: [], properties: {}, status },
            });
        }
        await db.skillPackage.create({
            data: {
                id: T.sharedPkg,
                organizationId: T.org,
                name: "Shared",
                description: "",
                tags: [],
                properties: {},
                status: "Deleted",
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.sharedGroup,
                skillPackageId: T.sharedPkg,
                name: "Group",
                description: "",
                tags: [],
                properties: {},
                sequence: 0,
            },
        });
        await db.skill.create({
            data: {
                id: T.sharedSkill,
                skillPackageId: T.sharedPkg,
                skillGroupId: T.sharedGroup,
                name: "Knots",
                description: "",
                tags: [],
                properties: {},
                sequence: 0,
            },
        });
        await db.skillCheck.create({
            data: {
                id: T.check,
                organizationId: T.org,
                assesseeId: T.assessee,
                assessorId: T.assessor,
                skillId: T.sharedSkill,
                result: "Pass",
                notes: "",
                checkedAt: new Date(),
            },
        });
        // Recorded by another org that subscribed to the package.
        await db.skillCheck.create({
            data: {
                id: SkillCheckId.create(),
                organizationId: T.otherOrg,
                assesseeId: T.otherOrgPerson,
                assessorId: T.otherOrgPerson,
                skillId: T.sharedSkill,
                result: "Pass",
                notes: "",
                checkedAt: new Date(),
            },
        });
        // A tombstone from that org too, which the blocker's count leaves out.
        await db.skillCheck.create({
            data: {
                id: SkillCheckId.create(),
                organizationId: T.otherOrg,
                assesseeId: T.otherOrgPerson,
                assessorId: null,
                skillId: T.sharedSkill,
                result: "Pass",
                notes: "",
                status: "Deleted",
                checkedAt: new Date(),
            },
        });

        await db.skillPackage.create({
            data: {
                id: T.ownPkg,
                organizationId: T.org,
                name: "Own",
                description: "",
                tags: [],
                properties: {},
            },
        });
        for (const [id, status] of [
            [T.binnedGroup, "Deleted"],
            [T.keptGroup, "Active"],
        ] as const) {
            await db.skillGroup.create({
                data: {
                    id,
                    skillPackageId: T.ownPkg,
                    name: id,
                    description: "",
                    tags: [],
                    properties: {},
                    sequence: 0,
                    status,
                },
            });
        }
        await db.skill.create({
            data: {
                id: T.binnedSkill,
                skillPackageId: T.ownPkg,
                skillGroupId: T.keptGroup,
                name: "Binned",
                description: "",
                tags: [],
                properties: {},
                sequence: 0,
                status: "Deleted",
            },
        });

        await logDelete("Team", T.expiredTeam, daysAgo(31));
        await logDelete("Team", T.freshTeam, daysAgo(5));
        await logDelete("SkillPackage", T.sharedPkg, daysAgo(60));
    });

    it("refuses to purge a record that isn't in the Rubbish bin", async () => {
        await expect(Trash.purge(ctx(), "team", T.activeTeam)).rejects.toThrow(
            /only a Deleted record is in the Rubbish bin/,
        );
        expect(await db.team.findUnique({ where: { id: T.activeTeam } })).not.toBeNull();
    });

    it("refuses to purge a skill package another organisation has recorded checks against, counting only live checks", async () => {
        await expect(Trash.purge(ctx(), "skillPackage", T.sharedPkg)).rejects.toThrow(
            /Other organisations have recorded 1 skill check/,
        );
        expect(await db.skillPackage.findUnique({ where: { id: T.sharedPkg } })).not.toBeNull();
    });

    it("purgeExpired purges past-window rows and reports blocked and undated ones", async () => {
        const summary = await Trash.purgeExpired(ctx(), now, ["team", "skillPackage"]);

        expect(summary.purged).toEqual([{ type: "team", id: T.expiredTeam }]);
        expect(summary.blocked).toEqual([
            expect.objectContaining({ type: "skillPackage", id: T.sharedPkg }),
        ]);
        expect(summary.undated).toEqual([{ type: "team", id: T.undatedTeam }]);
        expect(summary.failed).toEqual([]);

        expect(await db.team.findUnique({ where: { id: T.expiredTeam } })).toBeNull();
        expect(await db.team.findUnique({ where: { id: T.freshTeam } })).not.toBeNull();
        expect(
            await db.logEntry.findMany({
                where: { objectType: "Team", objectId: T.expiredTeam, action: "Purge" },
            }),
        ).toHaveLength(1);
    });

    it("purgeExpired is idempotent", async () => {
        const summary = await Trash.purgeExpired(ctx(), now, ["team"]);
        expect(summary.purged).toEqual([]);
    });

    it("purging a person keeps the checks they assessed, labelled with their name", async () => {
        await Trash.purge(ctx(), "person", T.assessor);

        expect(await db.person.findUnique({ where: { id: T.assessor } })).toBeNull();
        const check = await db.skillCheck.findUnique({ where: { id: T.check } });
        expect(check).toMatchObject({ assesseeId: T.assessee, assessorLabel: "Ada Assessor" });
        expect(
            await db.logEntry.findMany({
                where: { objectType: "Person", objectId: T.assessor, action: "Purge" },
            }),
        ).toHaveLength(1);
    });

    async function purgeRefs(objectType: string, objectId: string) {
        const [entry] = await db.logEntry.findMany({
            where: { objectType, objectId, action: "Purge" },
            include: { objects: true },
        });
        return entry!.objects
            .filter((ref) => ref.role !== "primary")
            .map((ref) => `${ref.role}:${ref.objectType}:${ref.objectId}`)
            .sort();
    }

    it("purging a skill refs its package and group", async () => {
        await Trash.purge(ctx(), "skill", T.binnedSkill);

        expect(await db.skill.findUnique({ where: { id: T.binnedSkill } })).toBeNull();
        expect(await purgeRefs("Skill", T.binnedSkill)).toEqual([
            `context:SkillGroup:${T.keptGroup}`,
            `context:SkillPackage:${T.ownPkg}`,
        ]);
    });

    it("purging a skill group refs its package", async () => {
        await Trash.purge(ctx(), "skillGroup", T.binnedGroup);

        expect(await db.skillGroup.findUnique({ where: { id: T.binnedGroup } })).toBeNull();
        expect(await purgeRefs("SkillGroup", T.binnedGroup)).toEqual([
            `context:SkillPackage:${T.ownPkg}`,
        ]);
    });

    it("recover moves a Deleted row back to Active through the entity's service", async () => {
        await Trash.recover(ctx(), "team", T.freshTeam);
        expect((await db.team.findUnique({ where: { id: T.freshTeam } }))?.status).toBe("Active");
    });
});

describe("Trash service: Audit Campaigns", () => {
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        team: TeamId.create(),
        toRecover: I3AuditCampaignId.create(),
        toPurge: I3AuditCampaignId.create(),
        archived: I3AuditCampaignId.create(),
        request: I3AuditRequestId.create(),
        form: FormInstanceId.create(),
    };

    const db = createMockPrisma();

    function ctx() {
        return createOrganizationMockContext({
            organizationId: T.org,
            user: { id: T.user, role: "admin" },
            prisma: db,
        });
    }

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: T.org, slug: T.org, createdAt: new Date() },
        });
        await db.team.create({
            data: { id: T.team, organizationId: T.org, name: "Rescue", tags: [], properties: {} },
        });
        for (const [id, name, status] of [
            [T.toRecover, "Recruit Nov 2026", "Deleted"],
            [T.toPurge, "Responder Nov 2026", "Deleted"],
            [T.archived, "Driver Nov 2026", "Archived"],
        ] as const) {
            await db.i3AuditCampaign.create({
                data: {
                    id,
                    organizationId: T.org,
                    name,
                    teamId: T.team,
                    d4hTeamId: 1,
                    d4hTeamName: "Rescue Team",
                    templates: [],
                    status,
                    sentAt: new Date("2026-11-01T00:00:00.000Z"),
                },
            });
        }
        await db.formInstance.create({
            data: { id: T.form, formKey: "d4h-i3-audit", organizationId: T.org, userId: null },
        });
        await db.i3AuditRequest.create({
            data: {
                id: T.request,
                organizationId: T.org,
                campaignId: T.toPurge,
                d4hMemberId: 42,
                memberName: "Sam Lee",
                email: null,
                heldItems: [],
                deliveryStatus: "NoEmail",
                formInstanceId: T.form,
            },
        });
    });

    it("lists Deleted campaigns only", async () => {
        const items = await Trash.list(ctx(), ["i3AuditCampaign"]);
        expect(items.map((i) => [i.type, i.id, i.name]).sort()).toEqual(
            [
                ["i3AuditCampaign", T.toPurge, "Responder Nov 2026"],
                ["i3AuditCampaign", T.toRecover, "Recruit Nov 2026"],
            ].sort(),
        );
    });

    it("recovers a campaign to Active through I3AuditCampaigns, logging a Recover", async () => {
        await Trash.recover(ctx(), "i3AuditCampaign", T.toRecover);

        expect((await db.i3AuditCampaign.findUnique({ where: { id: T.toRecover } }))?.status).toBe(
            "Active",
        );
        expect(
            await db.logEntry.findMany({
                where: {
                    objectType: "I3AuditCampaign",
                    objectId: T.toRecover,
                    action: "Recover",
                },
            }),
        ).toHaveLength(1);
    });

    it("refuses to purge a campaign that isn't in the Rubbish bin", async () => {
        await expect(Trash.purge(ctx(), "i3AuditCampaign", T.archived)).rejects.toThrow(
            /only a Deleted record is in the Rubbish bin/,
        );
    });

    it("purging a campaign removes it, its requests and their form instances, and logs the Purge", async () => {
        await Trash.purge(ctx(), "i3AuditCampaign", T.toPurge);

        expect(await db.i3AuditCampaign.findUnique({ where: { id: T.toPurge } })).toBeNull();
        expect(await db.i3AuditRequest.findUnique({ where: { id: T.request } })).toBeNull();
        expect(await db.formInstance.findUnique({ where: { id: T.form } })).toBeNull();
        // The team and the other campaigns are untouched.
        expect(await db.team.findUnique({ where: { id: T.team } })).not.toBeNull();
        expect(await db.i3AuditCampaign.count({ where: { teamId: T.team } })).toBe(2);
        expect(
            await db.logEntry.findMany({
                where: { objectType: "I3AuditCampaign", objectId: T.toPurge, action: "Purge" },
            }),
        ).toHaveLength(1);
    });
});

describe("Trash service: a team's I3 audits", () => {
    /** The team's campaigns, with whether the one member of each submitted an audit. */
    const CAMPAIGNS = [
        { name: "Draft", status: "Active", sent: false, submitted: false },
        { name: "Active", status: "Active", sent: true, submitted: true },
        { name: "Archived", status: "Archived", sent: true, submitted: true },
        { name: "Deleted", status: "Deleted", sent: true, submitted: false },
    ] as const;
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        team: TeamId.create(),
        otherTeam: TeamId.create(),
        standaloneAudit: I3AuditId.create(),
        draft: FormInstanceId.create(),
        otherTeamDraft: FormInstanceId.create(),
    };
    const at = new Date("2026-11-01T00:00:00.000Z");

    const db = createMockPrisma();

    async function seedForm() {
        const id = FormInstanceId.create();
        await db.formInstance.create({
            data: { id, formKey: "d4h-i3-audit", organizationId: T.org, userId: null },
        });
        return id;
    }

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: T.org, slug: T.org, createdAt: new Date() },
        });
        for (const teamId of [T.team, T.otherTeam]) {
            await db.team.create({
                data: { id: teamId, organizationId: T.org, name: teamId, status: "Deleted" },
            });
            for (const { name, status, sent, submitted } of CAMPAIGNS) {
                const campaignId = I3AuditCampaignId.create();
                await db.i3AuditCampaign.create({
                    data: {
                        id: campaignId,
                        organizationId: T.org,
                        name,
                        teamId,
                        d4hTeamId: 1,
                        d4hTeamName: "Rescue Team",
                        templates: [],
                        status,
                        sentAt: sent ? at : null,
                    },
                });
                const requestId = I3AuditRequestId.create();
                await db.i3AuditRequest.create({
                    data: {
                        id: requestId,
                        organizationId: T.org,
                        campaignId,
                        d4hMemberId: 42,
                        memberName: "Sam Lee",
                        email: null,
                        heldItems: [],
                        deliveryStatus: "NoEmail",
                        formInstanceId: await seedForm(),
                    },
                });
                if (submitted) {
                    await seedI3Audit(db, requestId, {
                        answers: { held: {}, missing: {}, extras: [], comments: "" },
                        submittedAt: at,
                    });
                }
            }
        }
        for (const [id, teamId] of [
            [T.draft, T.team],
            [T.otherTeamDraft, T.otherTeam],
        ] as const) {
            await db.formInstance.create({
                data: {
                    id,
                    formKey: "d4h-i3-standalone-audit",
                    organizationId: T.org,
                    userId: null,
                    formData: { teamId },
                },
            });
        }
        await db.i3Audit.create({
            data: {
                id: T.standaloneAudit,
                organizationId: T.org,
                teamId: T.team,
                d4hTeamId: 1,
                d4hTeamName: "Rescue Team",
                d4hMemberId: 43,
                memberName: "Kim Park",
                templates: [],
                heldItems: [],
                answers: {},
                auditor: "Officer",
                submittedAt: at,
                formInstanceId: await seedForm(),
            },
        });
    });

    it("purging a team takes all its campaigns, audits and drafts, logging a Purge for each but a draft", async () => {
        const ctx = createOrganizationMockContext({
            organizationId: T.org,
            user: { id: T.user },
            prisma: db,
        });
        const where = { teamId: T.team };
        const campaigns = await db.i3AuditCampaign.findMany({ where });
        const audits = await db.i3Audit.findMany({ where });
        expect([campaigns.length, audits.length]).toEqual([4, 3]);

        await Trash.purge(ctx, "team", T.team);

        expect(await db.team.findUnique({ where: { id: T.team } })).toBeNull();
        expect(await db.i3AuditCampaign.count({ where })).toBe(0);
        expect(await db.i3Audit.count({ where })).toBe(0);
        const purged = await db.logEntry.findMany({ where: { action: "Purge" } });
        expect(purged.map((entry) => entry.objectId).sort()).toEqual(
            [T.team, ...campaigns.map((c) => c.id), ...audits.map((a) => a.id)].sort(),
        );

        expect(await db.formInstance.findUnique({ where: { id: T.draft } })).toBeNull();

        // The other team keeps its campaigns, requests, audits, draft and form instances.
        expect(
            await db.formInstance.findUnique({ where: { id: T.otherTeamDraft } }),
        ).not.toBeNull();
        expect(await db.i3AuditCampaign.count()).toBe(4);
        expect(await db.i3AuditRequest.count()).toBe(4);
        expect(await db.i3Audit.count()).toBe(2);
        expect(await db.formInstance.count()).toBe(5);
    });

    it("deletes nothing if the team is recovered during its purge", async () => {
        const ctx = createOrganizationMockContext({
            organizationId: T.org,
            user: { id: T.user },
            prisma: db,
        });
        const where = { teamId: T.otherTeam };
        const findMany = db.i3Audit.findMany.bind(db.i3Audit);
        const spy = vi.spyOn(db.i3Audit, "findMany").mockImplementationOnce((async (
            args: Parameters<typeof findMany>[0],
        ) => {
            const found = await findMany(args);
            await db.team.update({ where: { id: T.otherTeam }, data: { status: "Active" } });
            return found;
        }) as unknown as typeof findMany);
        try {
            await expect(Trash.purge(ctx, "team", T.otherTeam)).rejects.toThrow();
        } finally {
            spy.mockRestore();
        }

        expect(await db.team.findUnique({ where: { id: T.otherTeam } })).not.toBeNull();
        expect(await db.i3AuditCampaign.count({ where })).toBe(4);
        expect(await db.i3Audit.count({ where })).toBe(2);
    });
});

describe("Trash service: I3 bundles", () => {
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        template: I3TemplateId.create(),
        toRecover: I3BundleId.create(),
        toPurge: I3BundleId.create(),
        active: I3BundleId.create(),
    };

    const db = createMockPrisma();

    function ctx() {
        return createOrganizationMockContext({
            organizationId: T.org,
            user: { id: T.user },
            prisma: db,
        });
    }

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: T.org, slug: T.org, createdAt: new Date() },
        });
        await db.i3Template.create({
            data: { id: T.template, organizationId: T.org, name: "Helmet", description: "" },
        });
        for (const [id, name, status] of [
            [T.toRecover, "Recruit", "Deleted"],
            [T.toPurge, "Responder", "Deleted"],
            [T.active, "Driver", "Active"],
        ] as const) {
            await db.i3Bundle.create({
                data: { id, organizationId: T.org, name, description: "", status },
            });
            await db.i3BundleItem.create({ data: { bundleId: id, templateId: T.template } });
        }
    });

    it("lists Deleted bundles only", async () => {
        const items = await Trash.list(ctx(), ["i3Bundle"]);
        expect(items.map((i) => [i.type, i.id, i.name]).sort()).toEqual(
            [
                ["i3Bundle", T.toPurge, "Responder"],
                ["i3Bundle", T.toRecover, "Recruit"],
            ].sort(),
        );
    });

    it("recovers a bundle through I3Bundles, keeping its lines", async () => {
        await Trash.recover(ctx(), "i3Bundle", T.toRecover);

        expect((await db.i3Bundle.findUnique({ where: { id: T.toRecover } }))?.status).toBe(
            "Active",
        );
        expect(await db.i3BundleItem.findMany({ where: { bundleId: T.toRecover } })).toHaveLength(
            1,
        );
        expect(
            await db.logEntry.findMany({
                where: { objectType: "I3Bundle", objectId: T.toRecover, action: "Recover" },
            }),
        ).toHaveLength(1);
    });

    it("refuses to purge a bundle that isn't in the Rubbish bin", async () => {
        await expect(Trash.purge(ctx(), "i3Bundle", T.active)).rejects.toThrow(
            /only a Deleted record is in the Rubbish bin/,
        );
    });

    it("purging a bundle removes it and its lines, and logs the Purge", async () => {
        // A campaign of the bundle, with an audit: both outlive it.
        const campaignId = I3AuditCampaignId.create();
        const requestId = I3AuditRequestId.create();
        const formInstanceId = FormInstanceId.create();
        const team = TeamId.create();
        await db.team.create({ data: { id: team, organizationId: T.org, name: "Rescue" } });
        await db.i3AuditCampaign.create({
            data: {
                id: campaignId,
                organizationId: T.org,
                name: "Responder Nov 2026",
                teamId: team,
                d4hTeamId: 1,
                d4hTeamName: "Rescue Team",
                bundleId: T.toPurge,
                templates: [],
                sentAt: new Date(),
            },
        });
        await db.formInstance.create({
            data: { id: formInstanceId, formKey: "d4h-i3-audit", organizationId: T.org },
        });
        await db.i3AuditRequest.create({
            data: {
                id: requestId,
                organizationId: T.org,
                campaignId,
                d4hMemberId: 42,
                memberName: "Sam Lee",
                heldItems: [],
                deliveryStatus: "NoEmail",
                formInstanceId,
            },
        });
        const auditId = await seedI3Audit(db, requestId, {
            answers: { held: {}, missing: {}, extras: [], comments: "" },
            submittedAt: new Date(),
        });

        await Trash.purge(ctx(), "i3Bundle", T.toPurge);

        expect(await db.i3Bundle.findUnique({ where: { id: T.toPurge } })).toBeNull();
        expect(await db.i3BundleItem.findMany({ where: { bundleId: T.toPurge } })).toEqual([]);
        expect(await requireCampaignById(ctx(), campaignId)).toMatchObject({ bundleName: null });
        expect(await requireAuditById(ctx(), auditId)).toMatchObject({ bundle: null });
        // The template and other bundles' lines are untouched.
        expect(await db.i3Template.findUnique({ where: { id: T.template } })).not.toBeNull();
        expect(await db.i3BundleItem.findMany({ where: { bundleId: T.active } })).toHaveLength(1);
        expect(
            await db.logEntry.findMany({
                where: { objectType: "I3Bundle", objectId: T.toPurge, action: "Purge" },
            }),
        ).toHaveLength(1);
    });
});

describe("Trash.runAutoPurge", () => {
    const T = {
        dueOrg: OrganizationId.create(),
        quietOrg: OrganizationId.create(),
        expiredTeam: TeamId.create(),
        freshTeam: TeamId.create(),
    };

    const db = createMockPrisma();
    const now = new Date("2026-06-01T00:00:00.000Z");

    beforeAll(async () => {
        for (const id of [T.dueOrg, T.quietOrg]) {
            await db.organization.create({
                data: { id, name: id, slug: id, createdAt: new Date() },
            });
        }
        for (const [id, organizationId, deletedAt] of [
            [T.expiredTeam, T.dueOrg, new Date("2026-04-01T00:00:00.000Z")],
            [T.freshTeam, T.quietOrg, new Date("2026-05-30T00:00:00.000Z")],
        ] as const) {
            await db.team.create({
                data: { id, organizationId, name: id, tags: [], properties: {}, status: "Deleted" },
            });
            await db.logEntry.create({
                data: {
                    id: nanoId16(),
                    scope: "organization",
                    organizationId,
                    action: "Delete",
                    objectType: "Team",
                    objectId: id,
                    timestamp: deletedAt,
                },
            });
        }
    });

    it("purges what's due under an actor-less rubbish-purge batch, and skips orgs with nothing due", async () => {
        const results = await Trash.runAutoPurge(db, now);

        expect(results).toEqual([
            {
                organizationId: T.dueOrg,
                summary: {
                    purged: [{ type: "team", id: T.expiredTeam }],
                    blocked: [],
                    undated: [],
                    failed: [],
                },
            },
        ]);
        expect(await db.team.findUnique({ where: { id: T.freshTeam } })).not.toBeNull();

        const batches = await db.logBatch.findMany();
        expect(batches).toEqual([expect.objectContaining({ operationKey: "rubbish-purge" })]);
        const [purge] = await db.logEntry.findMany({ where: { action: "Purge" } });
        expect(purge).toMatchObject({
            organizationId: T.dueOrg,
            objectId: T.expiredTeam,
            userId: null,
            batchId: batches[0].id,
        });
    });
});
