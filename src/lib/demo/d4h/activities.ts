/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { addDays, addMinutes, startOfDay } from "date-fns";

import { TZDate } from "@date-fns/tz";

import type { D4HActivityAttendance } from "@/lib/schemas/d4h/activity-attendance";

import { DEMO_D4H_TIMEZONE, DemoD4HIds } from "./ids";
import { DEMO_D4H_WHOAMI_MEMBER_INDEX, demoD4HMembers } from "./members";

export type DemoD4HActivityType = "Event" | "Exercise" | "Incident";

/** An event, exercise or incident, as D4H's list and detail endpoints answer it. */
export type DemoD4HActivity = {
    id: number;
    resourceType: DemoD4HActivityType;
    reference: string;
    referenceDescription: string;
    startsAt: string;
    endsAt: string;
    published: boolean;
    address: { street: string | null; town: string; region: string; country: string };
};

type ActivitySpec = {
    resourceType: DemoD4HActivityType;
    /** Days from today, in the team's timezone. */
    day: number;
    /** Start time, `HH:MM` in the team's timezone. */
    start: string;
    hours: number;
    reference: string;
    description: string;
    street: string | null;
    town: string;
};

const SPECS: ActivitySpec[] = [
    // Past
    {
        resourceType: "Exercise",
        day: -28,
        start: "18:30",
        hours: 3,
        reference: "EX-01",
        description: "Night search exercise",
        street: "Totara Park",
        town: "Erehwon",
    },
    {
        resourceType: "Event",
        day: -25,
        start: "19:00",
        hours: 2,
        reference: "EV-01",
        description: "Training night: radio procedures",
        street: "12 Station Road",
        town: "Erehwon",
    },
    {
        resourceType: "Exercise",
        day: -21,
        start: "09:00",
        hours: 6,
        reference: "EX-02",
        description: "USAR shoring workshop",
        street: "Old Quarry Road",
        town: "Erehwon",
    },
    {
        resourceType: "Event",
        day: -18,
        start: "19:00",
        hours: 2,
        reference: "EV-02",
        description: "Training night: first aid refresher",
        street: "12 Station Road",
        town: "Erehwon",
    },
    {
        resourceType: "Exercise",
        day: -14,
        start: "08:00",
        hours: 8,
        reference: "EX-03",
        description: "Flood response exercise",
        street: "Riverside Domain",
        town: "Lower Erehwon",
    },
    {
        resourceType: "Event",
        day: -11,
        start: "19:00",
        hours: 2,
        reference: "EV-03",
        description: "Training night: knots and rope",
        street: "12 Station Road",
        town: "Erehwon",
    },
    {
        resourceType: "Incident",
        day: -9,
        start: "02:00",
        hours: 10,
        reference: "IN-01",
        description: "Flooding, Riverside Road",
        street: "Riverside Road",
        town: "Lower Erehwon",
    },
    {
        resourceType: "Exercise",
        day: -7,
        start: "18:30",
        hours: 3,
        reference: "EX-04",
        description: "Map and compass navigation",
        street: "Totara Park",
        town: "Erehwon",
    },
    {
        resourceType: "Event",
        day: -4,
        start: "19:00",
        hours: 2,
        reference: "EV-04",
        description: "Gear check night",
        street: "12 Station Road",
        town: "Erehwon",
    },

    // Today
    {
        resourceType: "Event",
        day: 0,
        start: "09:00",
        hours: 12,
        reference: "EV-05",
        description: "Community preparedness day",
        street: "Erehwon Library",
        town: "Erehwon",
    },
    {
        resourceType: "Exercise",
        day: 0,
        start: "18:30",
        hours: 3,
        reference: "EX-05",
        description: "Evening comms exercise",
        street: "12 Station Road",
        town: "Erehwon",
    },

    // Upcoming
    {
        resourceType: "Exercise",
        day: 3,
        start: "18:30",
        hours: 3,
        reference: "EX-06",
        description: "Stretcher carry exercise",
        street: "Totara Park",
        town: "Erehwon",
    },
    {
        resourceType: "Event",
        day: 5,
        start: "19:00",
        hours: 2,
        reference: "EV-06",
        description: "Training night: welfare centre setup",
        street: "Erehwon Community Hall",
        town: "Erehwon",
    },
    {
        resourceType: "Exercise",
        day: 10,
        start: "08:00",
        hours: 8,
        reference: "EX-07",
        description: "Regional search and rescue exercise",
        street: null,
        town: "Upper Erehwon",
    },
    {
        resourceType: "Event",
        day: 12,
        start: "19:00",
        hours: 2,
        reference: "EV-07",
        description: "Team meeting",
        street: "12 Station Road",
        town: "Erehwon",
    },
    {
        resourceType: "Exercise",
        day: 17,
        start: "09:00",
        hours: 6,
        reference: "EX-08",
        description: "Swiftwater awareness",
        street: "Riverside Domain",
        town: "Lower Erehwon",
    },
];

function toUtcIso(date: Date): string {
    return new Date(date.getTime()).toISOString();
}

/**
 * The demo team's events, exercises and incident, placed relative to `now` in the team's
 * timezone: a few weeks either side, and one event and one exercise today. Call it per request,
 * so a server running past midnight moves with the day.
 */
export function demoD4HActivities(now: Date): DemoD4HActivity[] {
    const today = startOfDay(new TZDate(now.getTime(), DEMO_D4H_TIMEZONE));

    return SPECS.map((spec, index) => {
        const [hours, minutes] = spec.start.split(":").map(Number);
        const startsAt = addMinutes(addDays(today, spec.day), hours * 60 + minutes);
        const endsAt = addMinutes(startsAt, spec.hours * 60);
        return {
            id: DemoD4HIds.activityBase + index,
            resourceType: spec.resourceType,
            reference: spec.reference,
            referenceDescription: spec.description,
            startsAt: toUtcIso(startsAt),
            endsAt: toUtcIso(endsAt),
            published: true,
            address: {
                street: spec.street,
                town: spec.town,
                region: "Erehwon",
                country: "New Zealand",
            },
        };
    });
}

/**
 * Attendance on the demo activities, placed by {@link demoD4HActivities} for the same `now`:
 * - most members on each past activity, the rest `ABSENT`;
 * - Harriet (and a few others) `ATTENDING` today's activities;
 * - on each upcoming exercise, Harriet and a third of the team `ATTENDING`, the rest `REQUESTED`.
 *
 * Retired members attend nothing. Ids run from `DemoD4HIds.attendanceBase` in a fixed order, so
 * they don't change from day to day.
 */
export function demoD4HAttendance(now: Date): D4HActivityAttendance[] {
    const members = demoD4HMembers
        .map((member, index) => ({ member, index }))
        .filter(({ member }) => member.status !== "RETIRED");

    const records: D4HActivityAttendance[] = [];
    for (const [activityIndex, activity] of demoD4HActivities(now).entries()) {
        const { day } = SPECS[activityIndex];
        for (const { member, index } of members) {
            const status = attendanceStatus(activity, day, activityIndex, index);
            if (!status) continue;
            records.push({
                id: DemoD4HIds.attendanceBase + records.length,
                resourceType: "ActivityAttendance",
                activity: { id: activity.id, resourceType: activity.resourceType },
                member: { id: member.id, resourceType: "Member" },
                status,
                startsAt: activity.startsAt,
                endsAt: activity.endsAt,
            });
        }
    }
    return records;
}

function attendanceStatus(
    activity: DemoD4HActivity,
    day: number,
    activityIndex: number,
    memberIndex: number,
): D4HActivityAttendance["status"] | null {
    const isHarriet = memberIndex === DEMO_D4H_WHOAMI_MEMBER_INDEX;

    if (day < 0) {
        // The incident called out only part of the team.
        if (activity.resourceType === "Incident") return memberIndex < 12 ? "ATTENDING" : null;
        return (memberIndex + activityIndex) % 4 === 0 && !isHarriet ? "ABSENT" : "ATTENDING";
    }
    if (day === 0) {
        return isHarriet || memberIndex <= 5 ? "ATTENDING" : null;
    }
    if (activity.resourceType === "Exercise") {
        return isHarriet || memberIndex % 3 === 0 ? "ATTENDING" : "REQUESTED";
    }
    return null;
}
