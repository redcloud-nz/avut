/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { describe, expect, it } from "vitest";

import { TZDate } from "@date-fns/tz";

import { D4HProviderMetadata } from "@/lib/schemas/d4h-provider-metadata";
import { D4HActivity } from "@/lib/schemas/d4h/activity";
import { D4HActivityAttendance } from "@/lib/schemas/d4h/activity-attendance";
import { D4HEquipmentBrand } from "@/lib/schemas/d4h/equipment-brand";
import { D4HEquipmentCategory } from "@/lib/schemas/d4h/equipment-category";
import {
    D4HEquipmentItem,
    D4HEquipmentItemDetail,
    D4HEquipmentListItem,
} from "@/lib/schemas/d4h/equipment-item";
import { D4HEquipmentKind } from "@/lib/schemas/d4h/equipment-kind";
import { D4HEquipmentLocation } from "@/lib/schemas/d4h/equipment-location";
import { D4HEquipmentModel } from "@/lib/schemas/d4h/equipment-model";
import { D4HMember } from "@/lib/schemas/d4h/member";
import { D4HOrganisation } from "@/lib/schemas/d4h/organisation";
import { D4HTeamDetail } from "@/lib/schemas/d4h/team";
import { D4HWhoami } from "@/lib/schemas/d4h/whoami";

import { PERSONNEL_NAMES } from "../personnel";

import { demoD4HActivities, demoD4HAttendance } from "./activities";
import {
    demoD4HEquipmentBrands,
    demoD4HEquipmentCategories,
    demoD4HEquipmentKinds,
    demoD4HEquipmentLocations,
    demoD4HEquipmentModels,
} from "./catalogue";
import { demoD4HEquipmentItems } from "./equipment";
import { DEMO_D4H_TIMEZONE, DemoD4HIds } from "./ids";
import { demoD4HMembers } from "./members";
import {
    DEMO_D4H_ORGANISATION,
    DEMO_D4H_TEAM,
    DEMO_D4H_WHOAMI,
    demoD4HProviderMetadata,
} from "./organisation";

const NOW = new Date("2026-12-12T03:00:00Z"); // 4pm in Auckland

describe("demo D4H fixtures", () => {
    it("parse the organisation, team and whoami", () => {
        expect(() => D4HOrganisation.schema.parse(DEMO_D4H_ORGANISATION)).not.toThrow();
        expect(() => D4HTeamDetail.schema.parse(DEMO_D4H_TEAM)).not.toThrow();
        expect(() => D4HWhoami.schema.parse(DEMO_D4H_WHOAMI)).not.toThrow();
    });

    it("make Harriet Blackwood the whoami's member, with equipment and member access", () => {
        const [member] = DEMO_D4H_WHOAMI.members;
        expect(DEMO_D4H_WHOAMI.members).toHaveLength(1);
        expect(member.name).toBe("Harriet Blackwood");
        expect(member.owner.id).toBe(DemoD4HIds.team);
        for (const resource of ["Equipment", "Member"]) {
            expect(member.permissions[resource]).toMatchObject({
                READ: true,
                UPDATE: true,
                CREATE: true,
            });
        }
    });

    it("feed D4HProviderMetadata from the whoami and organisation", () => {
        const metadata = D4HProviderMetadata.schema.parse(demoD4HProviderMetadata());
        expect(metadata.serverCode).toBe("demo");
        expect(metadata.d4HTeams.map((t) => t.id)).toEqual([DemoD4HIds.team]);
        expect(metadata.d4HTeams[0].owner?.title).toBe(DEMO_D4H_ORGANISATION.title);
        expect(metadata.d4HOrganisations).toEqual([
            {
                id: DemoD4HIds.organisation,
                resourceType: "Organisation",
                title: DEMO_D4H_ORGANISATION.title,
            },
        ]);
    });

    it("have one member per demo person, each parsing with an email", () => {
        expect(demoD4HMembers.map((m) => m.name)).toEqual([...PERSONNEL_NAMES]);
        for (const [index, member] of demoD4HMembers.entries()) {
            expect(D4HMember.schema.parse(member).email.value).toMatch(/@demo\.avut\.nz$/);
            expect(member.id).toBe(DemoD4HIds.member(index));
        }
        const statuses = demoD4HMembers.map((m) => m.status);
        expect(statuses.filter((s) => s === "RETIRED")).toHaveLength(1);
        expect(statuses).toContain("NON_OPERATIONAL");
    });

    it("parse every catalogue list with its input schema", () => {
        for (const c of demoD4HEquipmentCategories) D4HEquipmentCategory.inputSchema.parse(c);
        for (const k of demoD4HEquipmentKinds) D4HEquipmentKind.inputSchema.parse(k);
        for (const b of demoD4HEquipmentBrands) D4HEquipmentBrand.inputSchema.parse(b);
        for (const m of demoD4HEquipmentModels) D4HEquipmentModel.inputSchema.parse(m);
        for (const l of demoD4HEquipmentLocations) D4HEquipmentLocation.schema.parse(l);

        const owners = [
            ...demoD4HEquipmentCategories,
            ...demoD4HEquipmentKinds,
            ...demoD4HEquipmentBrands,
            ...demoD4HEquipmentModels,
        ].map((r) => r.owner.resourceType);
        expect(owners).toContain("Organisation");
        expect(new Set(demoD4HEquipmentKinds.map((k) => k.type))).toEqual(
            new Set(["EQUIPMENT", "SUPPLY", "VEHICLE"]),
        );
    });

    it("parse every item as a list item, a detail and a plain item", () => {
        for (const item of demoD4HEquipmentItems) {
            D4HEquipmentListItem.schema.parse(item);
            D4HEquipmentItemDetail.schema.parse(item);
            D4HEquipmentItem.schema.parse(item);
        }
    });

    it("refer only to catalogue records and items that exist", () => {
        const ids = new Set(demoD4HEquipmentItems.map((i) => i.id));
        const memberIds = new Set(demoD4HMembers.map((m) => m.id));
        const locationIds = new Set(demoD4HEquipmentLocations.map((l) => l.id));
        for (const item of demoD4HEquipmentItems) {
            expect(demoD4HEquipmentKinds.some((k) => k.id === item.kind.id)).toBe(true);
            expect(demoD4HEquipmentCategories.some((c) => c.id === item.category.id)).toBe(true);
            for (const parent of item.parents) expect(ids.has(parent.id)).toBe(true);
            if (item.location?.resourceType === "Member") {
                expect(memberIds.has(item.location.id!)).toBe(true);
            } else if (item.location) {
                expect(locationIds.has(item.location.id!)).toBe(true);
            }
        }
    });

    it("include containers, every status, and items issued to Harriet", () => {
        expect(demoD4HEquipmentItems.some((i) => i.parents.length > 0)).toBe(true);
        expect(new Set(demoD4HEquipmentItems.map((i) => i.status))).toEqual(
            new Set(["OPERATIONAL", "UNSERVICEABLE", "LOST", "INACTIVE", "RETIRED"]),
        );
        expect(
            demoD4HEquipmentItems.filter(
                (i) =>
                    i.location?.resourceType === "Member" && i.location.id === DemoD4HIds.member(0),
            ).length,
        ).toBeGreaterThan(0);
    });

    it("parse every activity and attendance record", () => {
        for (const activity of demoD4HActivities(NOW)) D4HActivity.schema.parse(activity);
        for (const record of demoD4HAttendance(NOW)) D4HActivityAttendance.schema.parse(record);
    });

    it("place one event and one exercise today, in the team's timezone", () => {
        const today = new TZDate(NOW.getTime(), DEMO_D4H_TIMEZONE).toDateString();
        const todays = demoD4HActivities(NOW).filter(
            (a) => new TZDate(Date.parse(a.startsAt), DEMO_D4H_TIMEZONE).toDateString() === today,
        );
        expect(todays.map((a) => a.resourceType).sort()).toEqual(["Event", "Exercise"]);
        expect(demoD4HActivities(NOW).filter((a) => a.resourceType === "Incident")).toHaveLength(1);
    });

    it("put Harriet on today's activities and REQUESTED on upcoming exercises", () => {
        const activities = demoD4HActivities(NOW);
        const attendance = demoD4HAttendance(NOW);
        const harriet = DemoD4HIds.member(0);
        const today = new TZDate(NOW.getTime(), DEMO_D4H_TIMEZONE).toDateString();

        for (const activity of activities) {
            const records = attendance.filter((r) => r.activity.id === activity.id);
            const startsAt = Date.parse(activity.startsAt);
            if (new TZDate(startsAt, DEMO_D4H_TIMEZONE).toDateString() === today) {
                expect(records.some((r) => r.member.id === harriet)).toBe(true);
            } else if (startsAt > NOW.getTime() && activity.resourceType === "Exercise") {
                expect(records.some((r) => r.status === "REQUESTED")).toBe(true);
            } else if (startsAt < NOW.getTime()) {
                expect(records.filter((r) => r.status === "ATTENDING").length).toBeGreaterThan(0);
                expect(records.some((r) => r.status === "REQUESTED")).toBe(false);
            }
        }
    });

    it("keep attendance ids unique and stable from day to day", () => {
        const ids = demoD4HAttendance(NOW).map((r) => r.id);
        expect(new Set(ids).size).toBe(ids.length);
        const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
        expect(demoD4HAttendance(tomorrow).map((r) => r.id)).toEqual(ids);
    });
});
