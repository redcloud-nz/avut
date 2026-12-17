/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TRPCError } from "@trpc/server";

import { nanoId16 } from "@/lib/id";
import { OrganizationId } from "@/lib/schemas/organization";
import { PersonId } from "@/lib/schemas/person";
import { SkillId } from "@/lib/schemas/skill";
import { SkillCheckId } from "@/lib/schemas/skill-check";
import { SkillCheckSessionId } from "@/lib/schemas/skill-check-session";
import { SkillGroupId } from "@/lib/schemas/skill-group";
import { SkillPackageId } from "@/lib/schemas/skill-package";
import { SkillPackageSubscriptionId } from "@/lib/schemas/skill-package-subscription";
import { TeamId } from "@/lib/schemas/team";
import { UserId } from "@/lib/schemas/user";
import { createMockPrisma } from "@/test/create-prisma-mock";
import { createAuthenticatedMockContext } from "@/test/trpc-helpers";

import { skillCheckSessionsRouter } from "./skill-check-sessions-router";
import { skillChecksRouter } from "./skill-checks-router";

describe("skillChecks.getCompetencyMatrix", () => {
    // Dataset layout:
    //   People:  person1 Alice (Active, team1)
    //            person2 Bob   (Active, team1 + team2)
    //            person3 Charlie (Archived, team1)
    //   Teams:   team1 = [person1, person2, person3], team2 = [person2]
    //   Pkgs:    pkg1 "First Aid" (published) → grp1 "Basic Skills" → skill1 CPR freq=12 (Active)
    //                                                               → skill2 Bandaging freq=6 (Active)
    //                                                               → skill5 Deprecated (Archived)
    //                                        → grp2 "Advanced Skills" → skill3 Airway freq=12 (Active)
    //                                        → grp4 "Retired" (Deleted) → skill6 Splinting (Active, hidden)
    //                                        → grp5 "Legacy" (Archived) → skill7 Slings (Active, hidden)
    //            pkg2 "Advanced" (not published) → grp3 → skill4 (Active but unreachable)
    //   Checks (fake now = 2026-01-01 for isCurrent tests):
    //     person1+skill1+assessor1: Include 2025-01-01 "Fail" (old, expired → de-duped away)
    //     person1+skill1+assessor2: Include 2025-06-01 "Pass"       (newer, current → kept)
    //     person1+skill2+assessor1: Include 2025-10-15 "Pass"       (freq=6, expires 2026-04-15)
    //     person2+skill1+assessor1: Include 2024-12-01 "Pass"       (13 months ago → expired)
    //     person2+skill2+assessor1: Draft  2025-06-01  "StrongPass" (excluded by status filter)

    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        person1: PersonId.create(),
        person2: PersonId.create(),
        person3: PersonId.create(),
        person4: PersonId.create(),
        assessor1: PersonId.create(),
        assessor2: PersonId.create(),
        team1: TeamId.create(),
        team2: TeamId.create(),
        team3: TeamId.create(),
        pkg1: SkillPackageId.create(),
        pkg2: SkillPackageId.create(),
        grp1: SkillGroupId.create(),
        grp2: SkillGroupId.create(),
        grp4: SkillGroupId.create(),
        skill6: SkillId.create(),
        grp5: SkillGroupId.create(),
        skill7: SkillId.create(),
        grp3: SkillGroupId.create(),
        skill1: SkillId.create(),
        skill2: SkillId.create(),
        skill3: SkillId.create(),
        skill4: SkillId.create(),
        skill5: SkillId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });

        // People
        await db.person.create({
            data: {
                id: T.person1,
                organizationId: T.org,
                name: "Alice",
                email: `${T.person1}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.person2,
                organizationId: T.org,
                name: "Bob",
                email: `${T.person2}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.person3,
                organizationId: T.org,
                name: "Charlie",
                email: `${T.person3}@example.com`,
                status: "Archived" as never,
            },
        });
        await db.person.create({
            data: {
                id: T.person4,
                organizationId: T.org,
                name: "Dana",
                email: `${T.person4}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.assessor1,
                organizationId: T.org,
                name: "Assessor 1",
                email: `${T.assessor1}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.assessor2,
                organizationId: T.org,
                name: "Assessor 2",
                email: `${T.assessor2}@example.com`,
            },
        });

        // Teams
        await db.team.create({ data: { id: T.team1, organizationId: T.org, name: "Team A" } });
        await db.team.create({ data: { id: T.team2, organizationId: T.org, name: "Team B" } });
        await db.team.create({ data: { id: T.team3, organizationId: T.org, name: "Team C" } });
        await db.teamMembership.create({
            data: { id: nanoId16(), organizationId: T.org, teamId: T.team1, personId: T.person1 },
        });
        await db.teamMembership.create({
            data: { id: nanoId16(), organizationId: T.org, teamId: T.team1, personId: T.person2 },
        });
        await db.teamMembership.create({
            data: { id: nanoId16(), organizationId: T.org, teamId: T.team1, personId: T.person3 },
        }); // archived
        await db.teamMembership.create({
            data: { id: nanoId16(), organizationId: T.org, teamId: T.team2, personId: T.person2 },
        });
        // person4 is Active but was removed from team3 — the membership row persists as
        // Deleted (recoverable-deletion, #293) rather than being hard-deleted.
        await db.teamMembership.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                teamId: T.team3,
                personId: T.person4,
                status: "Deleted",
            },
        });

        // Skill packages
        await db.skillPackage.create({
            data: {
                id: T.pkg1,
                organizationId: T.org,
                name: "First Aid",
                description: "",
                properties: {},
                published: true,
            },
        });
        await db.skillPackage.create({
            data: {
                id: T.pkg2,
                organizationId: T.org,
                name: "Advanced",
                description: "",
                properties: {},
                published: false,
            },
        });

        // Skill groups
        await db.skillGroup.create({
            data: {
                id: T.grp1,
                skillPackageId: T.pkg1,
                name: "Basic Skills",
                description: "",
                properties: {},
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp2,
                skillPackageId: T.pkg1,
                name: "Advanced Skills",
                description: "",
                properties: {},
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp4,
                skillPackageId: T.pkg1,
                name: "Retired",
                description: "",
                properties: {},
                status: "Deleted",
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp5,
                skillPackageId: T.pkg1,
                name: "Legacy",
                description: "",
                properties: {},
                status: "Archived",
            },
        });
        await db.skill.create({
            data: {
                id: T.skill7,
                skillPackageId: T.pkg1,
                skillGroupId: T.grp5,
                name: "Slings",
                description: "",
                properties: {},
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp3,
                skillPackageId: T.pkg2,
                name: "Special",
                description: "",
                properties: {},
            },
        });

        // Skills
        await db.skill.create({
            data: {
                id: T.skill1,
                skillPackageId: T.pkg1,
                skillGroupId: T.grp1,
                name: "CPR",
                description: "",
                properties: {},
                frequency: 12,
            },
        });
        await db.skill.create({
            data: {
                id: T.skill2,
                skillPackageId: T.pkg1,
                skillGroupId: T.grp1,
                name: "Bandaging",
                description: "",
                properties: {},
                frequency: 6,
            },
        });
        await db.skill.create({
            data: {
                id: T.skill3,
                skillPackageId: T.pkg1,
                skillGroupId: T.grp2,
                name: "Airway",
                description: "",
                properties: {},
                frequency: 12,
            },
        });
        await db.skill.create({
            data: {
                id: T.skill4,
                skillPackageId: T.pkg2,
                skillGroupId: T.grp3,
                name: "Defibrillation",
                description: "",
                properties: {},
            },
        });
        await db.skill.create({
            data: {
                id: T.skill5,
                skillPackageId: T.pkg1,
                skillGroupId: T.grp1,
                name: "Deprecated",
                description: "",
                properties: {},
                status: "Archived" as never,
            },
        });
        await db.skill.create({
            data: {
                id: T.skill6,
                skillPackageId: T.pkg1,
                skillGroupId: T.grp4,
                name: "Splinting",
                description: "",
                properties: {},
            },
        });

        // Subscriptions (both packages)
        await db.skillPackageSubscription.create({
            data: { id: nanoId16(), organizationId: T.org, skillPackageId: T.pkg1 },
        });
        await db.skillPackageSubscription.create({
            data: { id: nanoId16(), organizationId: T.org, skillPackageId: T.pkg2 },
        });

        // Skill checks — two assessors let us create two Include checks for the same (assessee, skill)
        // without hitting the @@unique(assesseeId, assessorId, sessionId, skillId) constraint.
        await db.skillCheck.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                assesseeId: T.person1,
                assessorId: T.assessor1,
                skillId: T.skill1,
                result: "Fail",
                notes: "",
                status: "Include",
                checkedAt: new Date("2025-01-01"),
            },
        });
        await db.skillCheck.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                assesseeId: T.person1,
                assessorId: T.assessor2,
                skillId: T.skill1,
                result: "Pass",
                notes: "",
                status: "Include",
                checkedAt: new Date("2025-06-01"),
            },
        });
        await db.skillCheck.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                assesseeId: T.person1,
                assessorId: T.assessor1,
                skillId: T.skill2,
                result: "Pass",
                notes: "",
                status: "Include",
                checkedAt: new Date("2025-10-15"),
            },
        });
        await db.skillCheck.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                assesseeId: T.person2,
                assessorId: T.assessor1,
                skillId: T.skill1,
                result: "Pass",
                notes: "",
                status: "Include",
                checkedAt: new Date("2024-12-01"),
            },
        });
        await db.skillCheck.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                assesseeId: T.person2,
                assessorId: T.assessor1,
                skillId: T.skill2,
                result: "StrongPass",
                notes: "",
                status: "Draft",
                checkedAt: new Date("2025-06-01"),
            },
        });
    });

    function makeCaller() {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { skillCheck: ["view"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    describe("listSkillChecks with teamId", () => {
        it("keeps only the checks of the team's members", async () => {
            const checks = await makeCaller().listSkillChecks({
                organizationId: T.org,
                teamId: T.team2,
            });

            expect(checks.map((c) => c.assesseeId)).toEqual([T.person2, T.person2]);
        });

        it("keeps every member's checks", async () => {
            const checks = await makeCaller().listSkillChecks({
                organizationId: T.org,
                teamId: T.team1,
            });

            expect(checks).toHaveLength(5);
        });

        it("leaves out the checks of someone whose membership is Deleted", async () => {
            // person4's only membership, in team3, is Deleted. The check is removed again so the
            // rest of this dataset's tests don't see it.
            const check = await db.skillCheck.create({
                data: {
                    id: nanoId16(),
                    organizationId: T.org,
                    assesseeId: T.person4,
                    assessorId: T.assessor1,
                    skillId: T.skill1,
                    result: "Pass",
                    notes: "",
                    status: "Include",
                    checkedAt: new Date("2025-06-01"),
                },
            });
            try {
                const checks = await makeCaller().listSkillChecks({
                    organizationId: T.org,
                    teamId: T.team3,
                });

                expect(checks).toEqual([]);
            } finally {
                await db.skillCheck.delete({ where: { id: check.id } });
            }
        });
    });

    describe("personnel scope", () => {
        it("returns only active members of the given team", async () => {
            // team1 contains person1, person2 (Active) and person3 (Archived)
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                teamId: T.team1,
            });

            const ids = result.personnel.map((p) => p.id);
            expect(ids).toContain(T.person1);
            expect(ids).toContain(T.person2);
            expect(ids).not.toContain(T.person3);
            expect(result.personnel).toHaveLength(2);
        });

        it("returns only members of the specified team, not other org personnel", async () => {
            // team2 has only person2
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                teamId: T.team2,
            });

            expect(result.personnel).toHaveLength(1);
            expect(result.personnel[0].id).toBe(T.person2);
        });

        it("excludes a person whose membership was soft-deleted from that team's scope", async () => {
            // team3 has only person4, and their sole membership is Deleted.
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                teamId: T.team3,
            });

            expect(result.personnel).toHaveLength(0);
        });

        it("returns the person by id when personId is provided", async () => {
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person1,
            });

            expect(result.personnel).toEqual([{ id: T.person1, name: "Alice" }]);
        });

        it("returns empty personnel when the person is not active", async () => {
            // person3 exists in the org but is Archived
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person3,
            });

            expect(result.personnel).toHaveLength(0);
        });

        it("returns all active org personnel when no scope is provided", async () => {
            const result = await makeCaller().getCompetencyMatrix({ organizationId: T.org });

            const ids = result.personnel.map((p) => p.id);
            expect(ids).toContain(T.person1);
            expect(ids).toContain(T.person2);
            expect(ids).not.toContain(T.person3); // Archived
        });
    });

    describe("skill scope", () => {
        it("returns active skills from all subscribed packages", async () => {
            const result = await makeCaller().getCompetencyMatrix({ organizationId: T.org });

            const ids = result.skills.map((s) => s.id);
            expect(ids).toContain(T.skill1);
            expect(ids).toContain(T.skill2);
            expect(ids).toContain(T.skill3);
            expect(ids).not.toContain(T.skill4); // pkg2 not published
            expect(ids).not.toContain(T.skill5); // Archived
            expect(ids).not.toContain(T.skill6); // Active, but its group is Deleted
            expect(ids).not.toContain(T.skill7); // Active, but its group is Archived
        });

        it("filters to a single skill when skillId is provided", async () => {
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                skillId: T.skill1,
            });

            expect(result.skills).toHaveLength(1);
            expect(result.skills[0].id).toBe(T.skill1);
        });

        it("filters skills by skillGroupId", async () => {
            // grp1 has skill1, skill2 (Active) and skill5 (Archived — excluded)
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                skillGroupId: T.grp1,
            });

            const ids = result.skills.map((s) => s.id);
            expect(ids).toContain(T.skill1);
            expect(ids).toContain(T.skill2);
            expect(ids).not.toContain(T.skill5);
            expect(result.skills).toHaveLength(2);
        });

        it("filters skills by skillPackageId", async () => {
            // pkg1 has skill1, skill2, skill3 (Active), skill5 (Archived — excluded) and skill6
            // (in Deleted grp4 — excluded), skill7 (in Archived grp5 — excluded)
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                skillPackageId: T.pkg1,
            });

            const ids = result.skills.map((s) => s.id);
            expect(ids).toContain(T.skill1);
            expect(ids).toContain(T.skill2);
            expect(ids).toContain(T.skill3);
            expect(ids).not.toContain(T.skill5);
            expect(result.skills).toHaveLength(3);
        });

        it("returns each skill with its group and package ids", async () => {
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                skillId: T.skill1,
            });

            expect(result.skills[0]).toMatchObject({
                id: T.skill1,
                name: "CPR",
                skillGroupId: T.grp1,
                skillPackageId: T.pkg1,
            });
        });

        it("returns only the groups and packages containing an in-scope skill", async () => {
            // skill1 lives in grp1/pkg1; grp2 and pkg2 must not come along for the ride.
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                skillId: T.skill1,
            });

            expect(result.skillGroups.map((g) => g.id)).toEqual([T.grp1]);
            expect(result.skillPackages.map((p) => p.id)).toEqual([T.pkg1]);
        });

        it("returns every group of a subscribed package that has active skills", async () => {
            // pkg1 has grp1 (skill1, skill2), grp2 (skill3), Deleted grp4 and Archived grp5;
            // pkg2 is not published.
            const result = await makeCaller().getCompetencyMatrix({ organizationId: T.org });

            expect(result.skillGroups.map((g) => g.id).sort()).toEqual([T.grp1, T.grp2].sort());
            expect(result.skillPackages.map((p) => p.id)).toEqual([T.pkg1]);
        });
    });

    describe("competencies", () => {
        it("returns empty competencies when no check exists for the given scope", async () => {
            // person1 has no check for skill3
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person1,
                skillId: T.skill3,
            });

            expect(result.competencies).toHaveLength(0);
        });

        it("only includes Include-status checks", async () => {
            // person2 has an Include check for skill1 and a Draft check for skill2
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person2,
            });

            const skillIds = result.competencies.map((c) => c.skillId);
            expect(skillIds).toContain(T.skill1);
            expect(skillIds).not.toContain(T.skill2); // only Draft check
        });

        it("de-duplicates checks, keeping the most recent Include per (assessee, skill)", async () => {
            // person1+skill1 has two Include checks; the newer one (2025-06-01) should win
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person1,
                skillId: T.skill1,
            });

            expect(result.competencies).toHaveLength(1);
            expect(result.competencies[0].result).toBe("Pass");
        });

        it("returns a separate entry for each (assessee, skill) pair", async () => {
            // Active personnel × active skills with Include checks:
            //   person1+skill1, person1+skill2, person2+skill1  (person2+skill2 is Draft → excluded)
            const result = await makeCaller().getCompetencyMatrix({ organizationId: T.org });

            expect(result.competencies).toHaveLength(3);
        });
    });

    describe("isCurrent and expiresAt", () => {
        beforeEach(() => {
            vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00.000Z") });
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it("marks check as current when within the frequency window", async () => {
            // person1+skill1 newest check: 2025-06-01, freq=12 → expires 2026-06-01 > now
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person1,
                skillId: T.skill1,
            });

            expect(result.competencies[0].isCurrent).toBe(true);
        });

        it("marks check as expired when past the frequency window", async () => {
            // person2+skill1: 2024-12-01, freq=12 → expires 2025-12-01 < now
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person2,
                skillId: T.skill1,
            });

            expect(result.competencies[0].isCurrent).toBe(false);
        });

        it("computes expiresAt as checkedAt plus frequency months", async () => {
            // person1+skill2: checked 2025-10-15, freq=6 → expires 2026-04-15
            const result = await makeCaller().getCompetencyMatrix({
                organizationId: T.org,
                personId: T.person1,
                skillId: T.skill2,
            });

            const expected = new Date("2025-10-15T00:00:00.000Z");
            expected.setMonth(expected.getMonth() + 6);
            expect(result.competencies[0].expiresAt).toBe(expected.toISOString());
        });
    });

    describe("input validation", () => {
        it("rejects input with both teamId and personId", async () => {
            await expect(
                makeCaller().getCompetencyMatrix({
                    organizationId: T.org,
                    teamId: T.team1,
                    personId: T.person1,
                }),
            ).rejects.toThrow(TRPCError);
        });

        it("rejects input with both skillId and skillGroupId", async () => {
            await expect(
                makeCaller().getCompetencyMatrix({
                    organizationId: T.org,
                    skillId: T.skill1,
                    skillGroupId: T.grp1,
                }),
            ).rejects.toThrow(TRPCError);
        });

        it("rejects input with both skillGroupId and skillPackageId", async () => {
            await expect(
                makeCaller().getCompetencyMatrix({
                    organizationId: T.org,
                    skillGroupId: T.grp1,
                    skillPackageId: T.pkg1,
                }),
            ).rejects.toThrow(TRPCError);
        });
    });
});

describe("skillChecks.getCompetencyMatrix — skills with no reassessment interval", () => {
    const T = {
        org: OrganizationId.create(),
        user: nanoId16(),
        person: PersonId.create(),
        assessor: PersonId.create(),
        pkg: SkillPackageId.create(),
        grp: SkillGroupId.create(),
        skill: SkillId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });
        await db.person.create({
            data: {
                id: T.person,
                organizationId: T.org,
                name: "Alice",
                email: `${T.person}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.assessor,
                organizationId: T.org,
                name: "Assessor",
                email: `${T.assessor}@example.com`,
            },
        });
        await db.skillPackage.create({
            data: {
                id: T.pkg,
                organizationId: T.org,
                name: "First Aid",
                description: "",
                properties: {},
                published: true,
            },
        });
        await db.skillPackageSubscription.create({
            data: { id: nanoId16(), organizationId: T.org, skillPackageId: T.pkg },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp,
                skillPackageId: T.pkg,
                name: "Basic",
                description: "",
                properties: {},
            },
        });
        await db.skill.create({
            data: {
                id: T.skill,
                skillPackageId: T.pkg,
                skillGroupId: T.grp,
                name: "Situational Awareness",
                description: "",
                properties: {},
                frequency: 0,
            },
        });
        await db.skillCheck.create({
            data: {
                id: SkillCheckId.create(),
                organizationId: T.org,
                assesseeId: T.person,
                assessorId: T.assessor,
                skillId: T.skill,
                result: "Pass",
                notes: "",
                status: "Include",
                checkedAt: new Date("2020-01-01"),
            },
        });
    });

    function makeCaller() {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { skillCheck: ["view"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("reports a passing check as current with no expiry date", async () => {
        const result = await makeCaller().getCompetencyMatrix({
            organizationId: T.org,
            personId: T.person,
        });

        expect(result.competencies).toHaveLength(1);
        expect(result.competencies[0].expiresAt).toBeNull();
        expect(result.competencies[0].isCurrent).toBe(true);
    });
});

describe("skillChecks.getSkillCheck", () => {
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        user: nanoId16(),
        assessor: PersonId.create(),
        assessee: PersonId.create(),
        skill: SkillId.create(),
        check: SkillCheckId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });
        await db.person.create({
            data: {
                id: T.assessor,
                organizationId: T.org,
                name: "Dana Assessor",
                email: `${T.assessor}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.assessee,
                organizationId: T.org,
                name: "Pat Assessee",
                email: `${T.assessee}@example.com`,
            },
        });
        await db.skillCheck.create({
            data: {
                id: T.check,
                organizationId: T.org,
                assesseeId: T.assessee,
                assessorId: T.assessor,
                skillId: T.skill,
                result: "Pass",
                notes: "Solid technique",
                status: "Include",
                checkedAt: new Date(),
            },
        });
    });

    function makeCaller() {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { skillCheck: ["view"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("returns the check with the assessor's name resolved", async () => {
        const result = await makeCaller().getSkillCheck({
            organizationId: T.org,
            skillCheckId: T.check,
        });

        expect(result.notes).toBe("Solid technique");
        expect(result.result).toBe("Pass");
        expect(result.assessor).toEqual({ id: T.assessor, name: "Dana Assessor" });
    });

    it("throws NOT_FOUND for an unknown check", async () => {
        await expect(
            makeCaller().getSkillCheck({
                organizationId: T.org,
                skillCheckId: SkillCheckId.create(),
            }),
        ).rejects.toThrow(TRPCError);
    });

    it("does not return a check from another organization", async () => {
        await expect(
            makeCaller().getSkillCheck({
                organizationId: T.otherOrg,
                skillCheckId: T.check,
            }),
        ).rejects.toThrow(TRPCError);
    });
});

describe("skillChecks.searchChecks", () => {
    // Dataset: one standalone check in org (lateCheck, 2026-03-15 11:30 UTC: the 15th in UTC, the
    // 16th in NZ) and one in otherOrg. The user's display time zone is UTC. The service's filter
    // logic is tested in services/skill-checks.test.ts; this covers the procedure around it.
    const T = {
        org: OrganizationId.create(),
        otherOrg: OrganizationId.create(),
        user: UserId.create(),
        assessor: PersonId.create(),
        assessee: PersonId.create(),
        pkg: SkillPackageId.create(),
        grp: SkillGroupId.create(),
        skill: SkillId.create(),
        lateCheck: SkillCheckId.create(),
        otherOrgCheck: SkillCheckId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        for (const id of [T.org, T.otherOrg]) {
            await db.organization.create({
                data: { id, name: id, slug: id, createdAt: new Date() },
            });
        }
        await db.user.create({
            data: { id: T.user, name: "User", email: `${T.user}@example.com` },
        });
        await db.userConfig.create({
            data: { userId: T.user, key: "display.timeZone", value: "UTC" },
        });
        for (const [id, name] of [
            [T.assessor, "Dana Assessor"],
            [T.assessee, "Pat Assessee"],
        ] as const) {
            await db.person.create({
                data: { id, organizationId: T.org, name, email: `${id}@example.com` },
            });
        }
        await db.skillPackage.create({
            data: {
                id: T.pkg,
                organizationId: T.org,
                name: "Pkg",
                description: "",
                properties: {},
                published: true,
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp,
                skillPackageId: T.pkg,
                name: "Group",
                description: "",
                properties: {},
            },
        });
        await db.skill.create({
            data: {
                id: T.skill,
                skillPackageId: T.pkg,
                skillGroupId: T.grp,
                name: "Skill",
                description: "",
                properties: {},
            },
        });
        for (const [id, organizationId] of [
            [T.lateCheck, T.org],
            [T.otherOrgCheck, T.otherOrg],
        ] as const) {
            await db.skillCheck.create({
                data: {
                    id,
                    organizationId,
                    assesseeId: T.assessee,
                    assessorId: T.assessor,
                    skillId: T.skill,
                    result: "Pass",
                    notes: "",
                    status: "Include",
                    checkedAt: new Date("2026-03-15T11:30:00Z"),
                },
            });
        }
    });

    function makeCaller(permissions: Record<string, string[]> = { skillCheck: ["view"] }) {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { ...permissions, organization: ["view"] },
                prisma: db,
            }),
        );
    }

    const page = { filters: {}, page: 1, pageSize: 20 };

    it("is FORBIDDEN without skillCheck view", async () => {
        await expect(
            makeCaller({}).searchChecks({ organizationId: T.org, ...page }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("returns only the organization's own checks", async () => {
        const result = await makeCaller().searchChecks({ organizationId: T.org, ...page });

        expect(result.rows.map((row) => row.id)).toEqual([T.lateCheck]);
        expect(result.total).toBe(1);
        expect(result.rows[0]).toMatchObject({
            assessee: { id: T.assessee, name: "Pat Assessee" },
            assessor: { id: T.assessor, name: "Dana Assessor" },
            skill: { id: T.skill, name: "Skill" },
            session: null,
        });
    });

    it("judges the date filter in the caller's display time zone", async () => {
        // In the default zone (NZ) the check falls on the 16th; the caller's UTC puts it on the 15th.
        const result = await makeCaller().searchChecks({
            organizationId: T.org,
            ...page,
            filters: { from: "2026-03-15", to: "2026-03-15" },
        });

        expect(result.rows.map((row) => row.id)).toEqual([T.lateCheck]);
    });
});

describe("skillChecks.updateSkillCheck", () => {
    // `skillCheck` has no `"update"` action at all any more — the gate below is `["create"]`
    // (the same broad "records checks" grant a `skills-assessor` holds); it's the row-ownership
    // check inside the procedure (`assessorId === current user`) that stops one assessor editing
    // another's check.
    const T = {
        org: OrganizationId.create(),
        assessorUser: UserId.create(),
        otherUser: UserId.create(),
        assessorPerson: PersonId.create(),
        otherPerson: PersonId.create(),
        assessee: PersonId.create(),
        skill: SkillId.create(),
        check: SkillCheckId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: "update-check-org", createdAt: new Date() },
        });
        await db.person.create({
            data: {
                id: T.assessorPerson,
                organizationId: T.org,
                name: "Dana Assessor",
                email: `${T.assessorPerson}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.otherPerson,
                organizationId: T.org,
                name: "Sam Other",
                email: `${T.otherPerson}@example.com`,
            },
        });
        await db.person.create({
            data: {
                id: T.assessee,
                organizationId: T.org,
                name: "Pat Assessee",
                email: `${T.assessee}@example.com`,
            },
        });
        await db.organizationUser.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                userId: T.assessorUser,
                role: "skills-assessor",
                personId: T.assessorPerson,
            },
        });
        await db.organizationUser.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                userId: T.otherUser,
                role: "skills-assessor",
                personId: T.otherPerson,
            },
        });
        await db.skillCheck.create({
            data: {
                id: T.check,
                organizationId: T.org,
                assesseeId: T.assessee,
                assessorId: T.assessorPerson,
                skillId: T.skill,
                result: "Pass",
                notes: "Initial notes",
                status: "Include",
                checkedAt: new Date(),
            },
        });
    });

    function makeCaller(userId: UserId) {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: userId },
                permissions: { skillCheck: ["create"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("lets the check's own assessor amend it", async () => {
        const result = await makeCaller(T.assessorUser).updateSkillCheck({
            organizationId: T.org,
            skillCheckId: T.check,
            update: { result: "Fail", notes: "Revised" },
        });

        expect(result.result).toBe("Fail");
        expect(result.notes).toBe("Revised");
    });

    it("refuses a different assessor — row-ownership, not a permission gate", async () => {
        await expect(
            makeCaller(T.otherUser).updateSkillCheck({
                organizationId: T.org,
                skillCheckId: T.check,
                update: { result: "Pass", notes: "Not mine to change" },
            }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
});

describe("skillChecks — the session approval lock", () => {
    // Dataset:
    //   assessorUser → linked to assessorPerson, an assessor of draftSession and approvedSession
    //   removedUser  → linked to removedPerson, who recorded removedCheck in draftSession but has
    //                  since been taken off its assessors
    //   unlinkedUser → org member with no linked person
    //   draftSession    → Draft, holds draftCheck, draftCheckToDelete (on skill2, so it doesn't
    //                     share draftCheck's unique key; both by assessorPerson) and removedCheck,
    //                     plus pendingCheck (skill3, Pending, as after a reopen) and deadCheck
    //                     (skill4, Deleted), both by assessorPerson
    //   approvedSession → Include, holds approvedCheck, plus raceUpdateCheck (skill2) and
    //                     raceDeleteCheck (skill3) for the lost-race tests, all by assessorPerson
    //   standaloneCheck → no session, by assessorPerson
    //   standaloneEditCheck → no session, by assessorPerson (for the edit test)
    //   orphanedCheck   → no session, its assessor purged (assessorId null)
    //   skill           → in pkg, which the org subscribes to; skill2..4 have no rows
    //   withdrawnSkill  → in withdrawnPkg, which the org subscribes to but is unpublished
    //   otherOrg        → holds foreignPerson and foreignSkill (in foreignPkg, not subscribed)
    // Every check is seeded with checkedAt and recordedAt at SEEDED.
    // Each test writes to a check no other test reads, so they don't depend on order.
    const T = {
        org: OrganizationId.create(),
        assessorUser: UserId.create(),
        removedUser: UserId.create(),
        unlinkedUser: UserId.create(),
        assessorPerson: PersonId.create(),
        removedPerson: PersonId.create(),
        assessee: PersonId.create(),
        skill: SkillId.create(),
        skill2: SkillId.create(),
        skill3: SkillId.create(),
        skill4: SkillId.create(),
        draftSession: SkillCheckSessionId.create(),
        approvedSession: SkillCheckSessionId.create(),
        draftCheck: SkillCheckId.create(),
        draftCheckToDelete: SkillCheckId.create(),
        removedCheck: SkillCheckId.create(),
        pendingCheck: SkillCheckId.create(),
        deadCheck: SkillCheckId.create(),
        approvedCheck: SkillCheckId.create(),
        raceUpdateCheck: SkillCheckId.create(),
        raceDeleteCheck: SkillCheckId.create(),
        standaloneCheck: SkillCheckId.create(),
        orphanedCheck: SkillCheckId.create(),
        standaloneEditCheck: SkillCheckId.create(),
        pkg: SkillPackageId.create(),
        otherOrg: OrganizationId.create(),
        foreignPerson: PersonId.create(),
        foreignPkg: SkillPackageId.create(),
        foreignSkill: SkillId.create(),
        withdrawnPkg: SkillPackageId.create(),
        withdrawnSkill: SkillId.create(),
    };
    const SEEDED = new Date("2026-01-01T00:00:00.000Z");

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });
        for (const [id, name] of [
            [T.assessorPerson, "Dana Assessor"],
            [T.removedPerson, "Removed Assessor"],
            [T.assessee, "Pat Assessee"],
        ] as const) {
            await db.person.create({
                data: { id, organizationId: T.org, name, email: `${id}@example.com` },
            });
        }
        await db.organization.create({
            data: { id: T.otherOrg, name: "Other Org", slug: T.otherOrg, createdAt: new Date() },
        });
        await db.person.create({
            data: {
                id: T.foreignPerson,
                organizationId: T.otherOrg,
                name: "Foreign Person",
                email: `${T.foreignPerson}@example.com`,
            },
        });
        for (const [pkgId, organizationId, skillId, published] of [
            [T.pkg, T.org, T.skill, true],
            [T.foreignPkg, T.otherOrg, T.foreignSkill, true],
            [T.withdrawnPkg, T.org, T.withdrawnSkill, false],
        ] as const) {
            const skillGroupId = SkillGroupId.create();
            await db.skillPackage.create({
                data: {
                    id: pkgId,
                    organizationId,
                    name: pkgId,
                    description: "",
                    properties: {},
                    published,
                },
            });
            await db.skillGroup.create({
                data: {
                    id: skillGroupId,
                    skillPackageId: pkgId,
                    name: pkgId,
                    description: "",
                    properties: {},
                },
            });
            await db.skill.create({
                data: {
                    id: skillId,
                    skillPackageId: pkgId,
                    skillGroupId,
                    name: skillId,
                    description: "",
                    properties: {},
                },
            });
        }
        for (const skillPackageId of [T.pkg, T.withdrawnPkg]) {
            await db.skillPackageSubscription.create({
                data: {
                    id: SkillPackageSubscriptionId.create(),
                    organizationId: T.org,
                    skillPackageId,
                },
            });
        }

        for (const [userId, personId] of [
            [T.assessorUser, T.assessorPerson],
            [T.removedUser, T.removedPerson],
            [T.unlinkedUser, null],
        ] as const) {
            await db.organizationUser.create({
                data: {
                    id: nanoId16(),
                    organizationId: T.org,
                    userId,
                    role: "skills-assessor",
                    personId,
                },
            });
        }

        for (const [id, sessionNumber, status] of [
            [T.draftSession, 1, "Draft"],
            [T.approvedSession, 2, "Include"],
        ] as const) {
            await db.skillCheckSession.create({
                data: {
                    id,
                    organizationId: T.org,
                    name: `Session ${sessionNumber}`,
                    sessionNumber,
                    status,
                    startsAt: new Date(),
                    notes: "",
                    assessors: { connect: [{ id: T.assessorPerson }] },
                    assessees: { connect: [{ id: T.assessee }] },
                },
            });
        }

        for (const [id, sessionId, assessorId, skillId, status] of [
            [T.draftCheck, T.draftSession, T.assessorPerson, T.skill, "Draft"],
            [T.draftCheckToDelete, T.draftSession, T.assessorPerson, T.skill2, "Draft"],
            [T.removedCheck, T.draftSession, T.removedPerson, T.skill, "Draft"],
            [T.pendingCheck, T.draftSession, T.assessorPerson, T.skill3, "Pending"],
            [T.deadCheck, T.draftSession, T.assessorPerson, T.skill4, "Deleted"],
            [T.approvedCheck, T.approvedSession, T.assessorPerson, T.skill, "Include"],
            [T.raceUpdateCheck, T.approvedSession, T.assessorPerson, T.skill2, "Include"],
            [T.raceDeleteCheck, T.approvedSession, T.assessorPerson, T.skill3, "Include"],
            [T.standaloneCheck, null, T.assessorPerson, T.skill, "Draft"],
            [T.orphanedCheck, null, null, T.skill, "Draft"],
            [T.standaloneEditCheck, null, T.assessorPerson, T.skill2, "Draft"],
        ] as const) {
            await db.skillCheck.create({
                data: {
                    id,
                    organizationId: T.org,
                    sessionId,
                    assesseeId: T.assessee,
                    assessorId,
                    skillId,
                    result: "Pass",
                    notes: "",
                    status,
                    checkedAt: SEEDED,
                    recordedAt: SEEDED,
                },
            });
        }
    });

    function makeCaller(userId: UserId = T.assessorUser) {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: userId },
                permissions: { skillCheck: ["create", "delete"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    /**
     * Fake a write racing an approval of approvedSession, which prisma-mock can't interleave: the
     * up-front read sees it as Draft, as it would if the approval committed just after, and the
     * write's session lock loses the race (P2025). The `.catch` re-reads the session for real and
     * finds it approved. Returns the restore function.
     */
    function fakeLostApprovalRace() {
        const findUnique = db.skillCheckSession.findUnique.bind(db.skillCheckSession);
        const findSpy = vi.spyOn(db.skillCheckSession, "findUnique").mockImplementationOnce((async (
            args: Parameters<typeof findUnique>[0],
        ) => ({
            ...(await findUnique(args)),
            status: "Draft",
        })) as unknown as typeof findUnique);
        const updateSpy = vi
            .spyOn(db.skillCheckSession, "update")
            .mockRejectedValueOnce(
                Object.assign(new Error("Record to update not found."), { code: "P2025" }),
            );
        return () => {
            findSpy.mockRestore();
            updateSpy.mockRestore();
        };
    }

    describe("createSkillCheck", () => {
        const create = {
            assesseeId: T.assessee,
            assessorId: T.assessorPerson,
            skillId: T.skill,
            result: "Pass" as const,
            notes: "",
        };

        it("creates a standalone check", async () => {
            const skillCheckId = SkillCheckId.create();
            const created = await makeCaller().createSkillCheck({
                organizationId: T.org,
                skillCheckId,
                sessionId: null,
                create,
            });

            expect(created).toMatchObject({ id: skillCheckId, sessionId: null });
        });

        it("creates a standalone check as Include, so it counts in reports", async () => {
            const created = await makeCaller().createSkillCheck({
                organizationId: T.org,
                skillCheckId: SkillCheckId.create(),
                sessionId: null,
                create,
            });

            expect(created).toMatchObject({ status: "Include" });
        });

        it("stamps a standalone check's checkedAt and recordedAt with now", async () => {
            const now = new Date("2026-10-01T09:00:00.000Z");
            vi.useFakeTimers({ now, toFake: ["Date"] });
            try {
                const created = await makeCaller().createSkillCheck({
                    organizationId: T.org,
                    skillCheckId: SkillCheckId.create(),
                    sessionId: null,
                    create,
                });

                expect(created).toMatchObject({
                    checkedAt: now.toISOString(),
                    recordedAt: now.toISOString(),
                });
            } finally {
                vi.useRealTimers();
            }
        });

        it("back-dates a check to the given checkedAt, keeping recordedAt as now", async () => {
            const now = new Date("2026-10-01T09:00:00.000Z");
            const checkedAt = "2025-03-14T11:00:00.000Z";
            vi.useFakeTimers({ now, toFake: ["Date"] });
            try {
                const created = await makeCaller().createSkillCheck({
                    organizationId: T.org,
                    skillCheckId: SkillCheckId.create(),
                    sessionId: null,
                    create: { ...create, checkedAt },
                });

                expect(created).toMatchObject({ checkedAt, recordedAt: now.toISOString() });
            } finally {
                vi.useRealTimers();
            }
        });

        it("rejects a checkedAt in the future with BAD_REQUEST", async () => {
            const skillCheckId = SkillCheckId.create();
            await expect(
                makeCaller().createSkillCheck({
                    organizationId: T.org,
                    skillCheckId,
                    sessionId: null,
                    create: {
                        ...create,
                        checkedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
                    },
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });

            expect(await db.skillCheck.findUnique({ where: { id: skillCheckId } })).toBeNull();
        });

        it("rejects a session check with BAD_REQUEST — those go through setSessionSkillCheck", async () => {
            const skillCheckId = SkillCheckId.create();
            await expect(
                makeCaller().createSkillCheck({
                    organizationId: T.org,
                    skillCheckId,
                    sessionId: T.draftSession,
                    create,
                }),
            ).rejects.toMatchObject({ code: "BAD_REQUEST" });

            expect(await db.skillCheck.findUnique({ where: { id: skillCheckId } })).toBeNull();
        });

        for (const [label, userId, override, code] of [
            [
                "another person as the assessor",
                T.assessorUser,
                { assessorId: T.assessee },
                "FORBIDDEN",
            ],
            ["a caller with no linked person", T.unlinkedUser, {}, "BAD_REQUEST"],
            [
                "an assessee from another organization",
                T.assessorUser,
                { assesseeId: T.foreignPerson },
                "BAD_REQUEST",
            ],
            [
                "a skill from a package the organization doesn't subscribe to",
                T.assessorUser,
                { skillId: T.foreignSkill },
                "BAD_REQUEST",
            ],
            [
                "a skill from an unpublished package the organization subscribes to",
                T.assessorUser,
                { skillId: T.withdrawnSkill },
                "BAD_REQUEST",
            ],
        ] as const) {
            it(`rejects ${label} with ${code}`, async () => {
                const skillCheckId = SkillCheckId.create();
                await expect(
                    makeCaller(userId).createSkillCheck({
                        organizationId: T.org,
                        skillCheckId,
                        sessionId: null,
                        create: { ...create, ...override },
                    }),
                ).rejects.toMatchObject({ code });

                expect(await db.skillCheck.findUnique({ where: { id: skillCheckId } })).toBeNull();
            });
        }
    });

    describe("updateSkillCheck", () => {
        it("lets an assigned assessor amend their check in a Draft session", async () => {
            const updated = await makeCaller().updateSkillCheck({
                organizationId: T.org,
                skillCheckId: T.draftCheck,
                update: { result: "Fail", notes: "Revised" },
            });

            expect(updated).toMatchObject({ result: "Fail", notes: "Revised" });
            // An edit is a fresh record, not a fresh assessment.
            expect(updated.checkedAt).toBe(SEEDED.toISOString());
            expect(Date.parse(updated.recordedAt)).toBeGreaterThan(SEEDED.getTime());
        });

        it("moves a standalone check's recordedAt and not its checkedAt when it's edited", async () => {
            const updated = await makeCaller().updateSkillCheck({
                organizationId: T.org,
                skillCheckId: T.standaloneEditCheck,
                update: { result: "Fail", notes: "Revised" },
            });

            expect(updated).toMatchObject({ result: "Fail", checkedAt: SEEDED.toISOString() });
            expect(Date.parse(updated.recordedAt)).toBeGreaterThan(SEEDED.getTime());
        });

        it("refuses a check in an approved session with CONFLICT", async () => {
            await expect(
                makeCaller().updateSkillCheck({
                    organizationId: T.org,
                    skillCheckId: T.approvedCheck,
                    update: { result: "Fail", notes: "Too late" },
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });

            const check = await db.skillCheck.findUnique({ where: { id: T.approvedCheck } });
            expect(check?.result).toBe("Pass");
        });

        it("refuses the check's own assessor once removed from the session with FORBIDDEN", async () => {
            await expect(
                makeCaller(T.removedUser).updateSkillCheck({
                    organizationId: T.org,
                    skillCheckId: T.removedCheck,
                    update: { result: "Fail", notes: "" },
                }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });
        });

        it("refuses an unlinked user editing a check with no assessor with FORBIDDEN", async () => {
            await expect(
                makeCaller(T.unlinkedUser).updateSkillCheck({
                    organizationId: T.org,
                    skillCheckId: T.orphanedCheck,
                    update: { result: "Fail", notes: "" },
                }),
            ).rejects.toMatchObject({ code: "FORBIDDEN" });

            const check = await db.skillCheck.findUnique({ where: { id: T.orphanedCheck } });
            expect(check?.result).toBe("Pass");
        });

        it("moves a Pending check back to Draft when it's edited", async () => {
            const updated = await makeCaller().updateSkillCheck({
                organizationId: T.org,
                skillCheckId: T.pendingCheck,
                update: { result: "Fail", notes: "Rechecked" },
            });

            expect(updated).toMatchObject({ result: "Fail", status: "Draft" });
        });

        it("reports a check tombstoned after the pre-check (P2025) as NOT_FOUND", async () => {
            // prisma-mock can't interleave a concurrent delete, so fake the lost race's error.
            const spy = vi
                .spyOn(db.skillCheck, "update")
                .mockRejectedValueOnce(
                    Object.assign(new Error("Record to update not found."), { code: "P2025" }),
                );
            try {
                await expect(
                    makeCaller().updateSkillCheck({
                        organizationId: T.org,
                        skillCheckId: T.draftCheck,
                        update: { result: "Fail", notes: "" },
                    }),
                ).rejects.toMatchObject({ code: "NOT_FOUND" });
            } finally {
                spy.mockRestore();
            }
        });

        it("reports a session approved after the lock check (P2025) as CONFLICT", async () => {
            const restore = fakeLostApprovalRace();
            try {
                await expect(
                    makeCaller().updateSkillCheck({
                        organizationId: T.org,
                        skillCheckId: T.raceUpdateCheck,
                        update: { result: "Fail", notes: "Too late" },
                    }),
                ).rejects.toMatchObject({ code: "CONFLICT" });
            } finally {
                restore();
            }
            // No assertion on the check: prisma-mock doesn't roll back an array `$transaction`
            // when one of its statements rejects, as Postgres does.
        });

        it("throws NOT_FOUND for a Deleted check and leaves it alone", async () => {
            await expect(
                makeCaller().updateSkillCheck({
                    organizationId: T.org,
                    skillCheckId: T.deadCheck,
                    update: { result: "Fail", notes: "" },
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });

            const check = await db.skillCheck.findUnique({ where: { id: T.deadCheck } });
            expect(check).toMatchObject({ result: "Pass", status: "Deleted" });
        });

        it("throws NOT_FOUND for an unknown check", async () => {
            await expect(
                makeCaller().updateSkillCheck({
                    organizationId: T.org,
                    skillCheckId: SkillCheckId.create(),
                    update: { result: "Fail", notes: "" },
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });
    });

    describe("deleteSkillCheck", () => {
        it("refuses a check in an approved session with CONFLICT", async () => {
            await expect(
                makeCaller().deleteSkillCheck({
                    organizationId: T.org,
                    skillCheckId: T.approvedCheck,
                }),
            ).rejects.toMatchObject({ code: "CONFLICT" });

            expect(
                await db.skillCheck.findUnique({ where: { id: T.approvedCheck } }),
            ).not.toBeNull();
        });

        it("tombstones a check in a Draft session, then treats it as gone", async () => {
            await makeCaller().deleteSkillCheck({
                organizationId: T.org,
                skillCheckId: T.draftCheckToDelete,
            });

            const check = await db.skillCheck.findUnique({ where: { id: T.draftCheckToDelete } });
            expect(check?.status).toBe("Deleted");
            // The tombstone moves recordedAt only.
            expect(check?.checkedAt).toEqual(SEEDED);
            expect(check!.recordedAt.getTime()).toBeGreaterThan(SEEDED.getTime());

            await expect(
                makeCaller().deleteSkillCheck({
                    organizationId: T.org,
                    skillCheckId: T.draftCheckToDelete,
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });

        it("reports a session approved after the lock check (P2025) as CONFLICT", async () => {
            const restore = fakeLostApprovalRace();
            try {
                await expect(
                    makeCaller().deleteSkillCheck({
                        organizationId: T.org,
                        skillCheckId: T.raceDeleteCheck,
                    }),
                ).rejects.toMatchObject({ code: "CONFLICT" });
            } finally {
                restore();
            }
            // As above, no assertion on the check: prisma-mock doesn't roll back.
        });

        it("hard-deletes a standalone check", async () => {
            await makeCaller().deleteSkillCheck({
                organizationId: T.org,
                skillCheckId: T.standaloneCheck,
            });

            expect(await db.skillCheck.findUnique({ where: { id: T.standaloneCheck } })).toBeNull();
        });

        it("throws NOT_FOUND for an unknown check", async () => {
            await expect(
                makeCaller().deleteSkillCheck({
                    organizationId: T.org,
                    skillCheckId: SkillCheckId.create(),
                }),
            ).rejects.toMatchObject({ code: "NOT_FOUND" });
        });
    });
});

describe("skillChecks reads ignore Deleted checks", () => {
    // Dataset: one session holding liveCheck (Draft) and deletedCheck (Deleted) for the same
    // assessee and assessor, on different skills.
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        assessor: PersonId.create(),
        assessee: PersonId.create(),
        pkg: SkillPackageId.create(),
        grp: SkillGroupId.create(),
        skill1: SkillId.create(),
        skill2: SkillId.create(),
        session: SkillCheckSessionId.create(),
        liveCheck: SkillCheckId.create(),
        deletedCheck: SkillCheckId.create(),
    };

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });
        for (const [id, name] of [
            [T.assessor, "Dana Assessor"],
            [T.assessee, "Pat Assessee"],
        ] as const) {
            await db.person.create({
                data: { id, organizationId: T.org, name, email: `${id}@example.com` },
            });
        }
        await db.skillPackage.create({
            data: {
                id: T.pkg,
                organizationId: T.org,
                name: "Pkg",
                description: "",
                properties: {},
                published: true,
            },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp,
                skillPackageId: T.pkg,
                name: "Group",
                description: "",
                properties: {},
            },
        });
        for (const [id, name] of [
            [T.skill1, "Skill 1"],
            [T.skill2, "Skill 2"],
        ] as const) {
            await db.skill.create({
                data: {
                    id,
                    skillPackageId: T.pkg,
                    skillGroupId: T.grp,
                    name,
                    description: "",
                    properties: {},
                },
            });
        }
        await db.skillCheckSession.create({
            data: {
                id: T.session,
                organizationId: T.org,
                name: "Session",
                sessionNumber: 1,
                status: "Draft",
                startsAt: new Date(),
                notes: "",
            },
        });
        for (const [id, skillId, status] of [
            [T.liveCheck, T.skill1, "Draft"],
            [T.deletedCheck, T.skill2, "Deleted"],
        ] as const) {
            await db.skillCheck.create({
                data: {
                    id,
                    organizationId: T.org,
                    sessionId: T.session,
                    assesseeId: T.assessee,
                    assessorId: T.assessor,
                    skillId,
                    result: "Pass",
                    notes: "",
                    status,
                    checkedAt: new Date(),
                },
            });
        }
    });

    function makeCaller() {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { skillCheck: ["view"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("listSkillChecks leaves out the Deleted check", async () => {
        const checks = await makeCaller().listSkillChecks({
            organizationId: T.org,
            sessionId: T.session,
        });

        expect(checks.map((c) => c.id)).toEqual([T.liveCheck]);
    });

    it("searchChecks leaves out the Deleted check", async () => {
        const { rows, total } = await makeCaller().searchChecks({
            organizationId: T.org,
            filters: {},
            page: 1,
            pageSize: 20,
        });

        expect(rows.map((c) => c.id)).toEqual([T.liveCheck]);
        expect(total).toBe(1);
    });

    it("getSkillCheck throws NOT_FOUND for the Deleted check", async () => {
        await expect(
            makeCaller().getSkillCheck({ organizationId: T.org, skillCheckId: T.deletedCheck }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("getSkillCheck still returns the live check", async () => {
        const check = await makeCaller().getSkillCheck({
            organizationId: T.org,
            skillCheckId: T.liveCheck,
        });

        expect(check.id).toBe(T.liveCheck);
    });
});

describe("skillChecks.getCompetencyMatrix — a session check's date", () => {
    // Dataset: session (dated SESSION_DATE, long before the check is recorded) with assessor
    // (linked to user) assessing assessee on skill (frequency 12). The test records and approves
    // the check through skillCheckSessions, as the app does.
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        assessor: PersonId.create(),
        assessee: PersonId.create(),
        pkg: SkillPackageId.create(),
        grp: SkillGroupId.create(),
        skill: SkillId.create(),
        session: SkillCheckSessionId.create(),
    };
    const SESSION_DATE = new Date("2025-03-14T00:00:00.000Z");

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });
        for (const [id, name] of [
            [T.assessor, "Dana Assessor"],
            [T.assessee, "Pat Assessee"],
        ] as const) {
            await db.person.create({
                data: { id, organizationId: T.org, name, email: `${id}@example.com` },
            });
        }
        await db.organizationUser.create({
            data: {
                id: nanoId16(),
                organizationId: T.org,
                userId: T.user,
                role: "member",
                personId: T.assessor,
            },
        });
        await db.skillPackage.create({
            data: {
                id: T.pkg,
                organizationId: T.org,
                name: "Pkg",
                description: "",
                properties: {},
                published: true,
            },
        });
        await db.skillPackageSubscription.create({
            data: { id: nanoId16(), organizationId: T.org, skillPackageId: T.pkg },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp,
                skillPackageId: T.pkg,
                name: "Group",
                description: "",
                properties: {},
            },
        });
        await db.skill.create({
            data: {
                id: T.skill,
                skillPackageId: T.pkg,
                skillGroupId: T.grp,
                name: "Skill",
                description: "",
                properties: {},
                frequency: 12,
            },
        });
        await db.skillCheckSession.create({
            data: {
                id: T.session,
                organizationId: T.org,
                name: "Session",
                sessionNumber: 1,
                startsAt: SESSION_DATE,
                endsAt: SESSION_DATE,
                notes: "",
                assessors: { connect: [{ id: T.assessor }] },
                assessees: { connect: [{ id: T.assessee }] },
                skills: { connect: [{ id: T.skill }] },
            },
        });
    });

    function context() {
        return createAuthenticatedMockContext({
            user: { id: T.user },
            permissions: {
                organization: ["view"],
                skillCheckSession: ["update", "approve"],
                skillCheck: ["create", "view"],
            },
            prisma: db,
        });
    }

    it("reports the session's date as checkedAt, and computes expiry from it", async () => {
        const sessions = skillCheckSessionsRouter.createCaller(context());
        const check = await sessions.setSessionSkillCheck({
            organizationId: T.org,
            skillCheckSessionId: T.session,
            assesseeId: T.assessee,
            skillId: T.skill,
            result: "Pass",
            notes: "",
        });
        await sessions.approveSession({
            organizationId: T.org,
            sessionId: T.session,
            includedCheckIds: [check.id],
        });

        const { competencies } = await skillChecksRouter
            .createCaller(context())
            .getCompetencyMatrix({ organizationId: T.org, personId: T.assessee });

        expect(competencies).toEqual([
            expect.objectContaining({
                checkId: check.id,
                checkedAt: SESSION_DATE.toISOString(),
                expiresAt: new Date("2026-03-14T00:00:00.000Z").toISOString(),
            }),
        ]);
    });
});

describe("skillChecks.getCompetencyMatrix — checks with the same checkedAt", () => {
    // Dataset: assessee has Include checks from three assessors, all checked on SAME_DAY (as for
    // two sessions on one day), on two skills:
    //   skillA: earlierA (recorded 09:00, Fail) is seeded before laterA (recorded 10:00, Pass)
    //   skillB: lowB and highB recorded at the same moment; lowB (the smaller id) seeded first
    // Seeding the losers first means insertion order alone would pick them.
    const T = {
        org: OrganizationId.create(),
        user: UserId.create(),
        assessee: PersonId.create(),
        assessor1: PersonId.create(),
        assessor2: PersonId.create(),
        pkg: SkillPackageId.create(),
        grp: SkillGroupId.create(),
        skillA: SkillId.create(),
        skillB: SkillId.create(),
        earlierA: SkillCheckId.create(),
        laterA: SkillCheckId.create(),
        lowB: SkillCheckId.schema.parse("0000000000000000"),
        highB: SkillCheckId.schema.parse("zzzzzzzzzzzzzzzz"),
    };
    const SAME_DAY = new Date("2025-06-01T00:00:00.000Z");

    const db = createMockPrisma();

    beforeAll(async () => {
        await db.organization.create({
            data: { id: T.org, name: "Test Org", slug: T.org, createdAt: new Date() },
        });
        for (const [id, name] of [
            [T.assessee, "Pat Assessee"],
            [T.assessor1, "Assessor One"],
            [T.assessor2, "Assessor Two"],
        ] as const) {
            await db.person.create({
                data: { id, organizationId: T.org, name, email: `${id}@example.com` },
            });
        }
        await db.skillPackage.create({
            data: {
                id: T.pkg,
                organizationId: T.org,
                name: "Pkg",
                description: "",
                properties: {},
                published: true,
            },
        });
        await db.skillPackageSubscription.create({
            data: { id: nanoId16(), organizationId: T.org, skillPackageId: T.pkg },
        });
        await db.skillGroup.create({
            data: {
                id: T.grp,
                skillPackageId: T.pkg,
                name: "Group",
                description: "",
                properties: {},
            },
        });
        for (const [id, name] of [
            [T.skillA, "Skill A"],
            [T.skillB, "Skill B"],
        ] as const) {
            await db.skill.create({
                data: {
                    id,
                    skillPackageId: T.pkg,
                    skillGroupId: T.grp,
                    name,
                    description: "",
                    properties: {},
                    frequency: 12,
                },
            });
        }
        for (const [id, assessorId, skillId, result, recordedAt] of [
            [T.earlierA, T.assessor1, T.skillA, "Fail", "2025-06-01T09:00:00.000Z"],
            [T.laterA, T.assessor2, T.skillA, "Pass", "2025-06-01T10:00:00.000Z"],
            [T.lowB, T.assessor1, T.skillB, "Fail", "2025-06-01T09:00:00.000Z"],
            [T.highB, T.assessor2, T.skillB, "Pass", "2025-06-01T09:00:00.000Z"],
        ] as const) {
            await db.skillCheck.create({
                data: {
                    id,
                    organizationId: T.org,
                    assesseeId: T.assessee,
                    assessorId,
                    skillId,
                    result,
                    notes: "",
                    status: "Include",
                    checkedAt: SAME_DAY,
                    recordedAt: new Date(recordedAt),
                },
            });
        }
    });

    function makeCaller() {
        return skillChecksRouter.createCaller(
            createAuthenticatedMockContext({
                user: { id: T.user },
                permissions: { skillCheck: ["view"], organization: ["view"] },
                prisma: db,
            }),
        );
    }

    it("picks the later recorded check, then the higher id", async () => {
        const { competencies } = await makeCaller().getCompetencyMatrix({
            organizationId: T.org,
            personId: T.assessee,
        });

        const bySkill = Object.fromEntries(competencies.map((c) => [c.skillId, c.checkId]));
        expect(bySkill).toEqual({ [T.skillA]: T.laterA, [T.skillB]: T.highB });
    });
});
