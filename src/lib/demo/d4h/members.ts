/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { D4HMember, D4HMemberStatus } from "@/lib/schemas/d4h/member";

import { EMAIL_DOMAIN, emailLocalPart, PERSONNEL_NAMES } from "../personnel";

import { DemoD4HIds } from "./ids";

/** Harriet Blackwood, the person the demo owner login is linked to and the whoami's member. */
export const DEMO_D4H_WHOAMI_MEMBER_INDEX = 0;

/** Indexes into `PERSONNEL_NAMES` of the members who aren't `OPERATIONAL`. */
const NON_OPERATIONAL_INDEXES = new Set([9, 18, 26]);
const RETIRED_INDEX = 31;

function memberStatus(index: number): D4HMemberStatus {
    if (index === RETIRED_INDEX) return "RETIRED";
    if (NON_OPERATIONAL_INDEXES.has(index)) return "NON_OPERATIONAL";
    return "OPERATIONAL";
}

function memberPosition(index: number): string {
    if (index === 0) return "Team Leader";
    if (index === 1) return "Deputy Team Leader";
    if (index < 6) return "Squad Leader";
    if (index >= 28) return "Trainee";
    return "Responder";
}

/**
 * One D4H member per demo person, in `PERSONNEL_NAMES` order: `demoD4HMembers[i]` is person `i`,
 * with id `DemoD4HIds.member(i)`. Every member has an email, the same one the seed gives the person.
 */
export const demoD4HMembers: D4HMember[] = PERSONNEL_NAMES.map((name, index) => ({
    id: DemoD4HIds.member(index),
    resourceType: "Member",
    email: { value: `${emailLocalPart(name)}@${EMAIL_DOMAIN}`, verified: true },
    name,
    owner: { id: DemoD4HIds.team, resourceType: "Team" },
    position: memberPosition(index),
    ref: `ERT-${String(index + 1).padStart(2, "0")}`,
    role: { id: null, resourceType: "Role" },
    status: memberStatus(index),
}));
