/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import "server-only";

import {
    demoD4HActivities,
    demoD4HAttendance,
    type DemoD4HActivity,
    type DemoD4HActivityType,
} from "@/lib/demo/d4h/activities";
import {
    demoD4HEquipmentBrands,
    demoD4HEquipmentCategories,
    demoD4HEquipmentKinds,
    demoD4HEquipmentLocations,
    demoD4HEquipmentModels,
} from "@/lib/demo/d4h/catalogue";
import { demoD4HEquipmentItems } from "@/lib/demo/d4h/equipment";
import { DemoD4HIds } from "@/lib/demo/d4h/ids";
import { demoD4HMembers } from "@/lib/demo/d4h/members";
import { DEMO_D4H_ORGANISATION, DEMO_D4H_TEAM, DEMO_D4H_WHOAMI } from "@/lib/demo/d4h/organisation";

/*
 * AVUT's dev-only fake D4H. `getD4HFetchClient` passes `demoD4HFetch` as openapi-fetch's `fetch`
 * for a `demo` token, so every request to the demo server is answered here from the fixtures in
 * `src/lib/demo/d4h/`, and none leaves the process.
 *
 * It answers only the endpoints AVUT calls, and honours their filters. Anything else gets a JSON
 * 404 and a warning naming it, so a missing route shows up as an error rather than as empty data.
 * Writes succeed and change nothing.
 */

const STATUS_TEXT: Record<number, string> = {
    200: "OK",
    201: "Created",
    400: "Bad Request",
    404: "Not Found",
};

function json(status: number, body: unknown): Response {
    return Response.json(body, { status, statusText: STATUS_TEXT[status] });
}

function notFound(message: string): Response {
    return json(404, { statusCode: 404, error: "Not Found", message });
}

function badRequest(message: string): Response {
    return json(400, { statusCode: 400, error: "Bad Request", message });
}

/** A list response the way D4H shapes one. No caller pages, so it's always the whole list. */
function list(results: unknown[]): Response {
    return json(200, { results, page: 0, pageSize: results.length, totalSize: results.length });
}

/** The ids a created item gets: a counter above every fixture band, so a read of one 404s. */
let nextCreatedId = 99_000;

/** Thrown by a query-parameter reader to answer the request with a 400. */
class BadQueryError extends Error {}

/** Every value of a repeated numeric query parameter (`id=1&id=2`), or `null` when it's absent. */
function numbers(query: URLSearchParams, name: string): number[] | null {
    const values = query.getAll(name);
    if (values.length === 0) return null;
    return values.map((value) => {
        const number = Number(value);
        if (!Number.isInteger(number)) throw new BadQueryError(`${name} must be an integer`);
        return number;
    });
}

/** A date-time query parameter in milliseconds, or `null` when it's absent. */
function time(query: URLSearchParams, name: string): number | null {
    const value = query.get(name);
    if (value === null) return null;
    const ms = Date.parse(value);
    if (Number.isNaN(ms)) throw new BadQueryError(`${name} must be a date-time`);
    return ms;
}

/** Keep the records whose `key` is one of `wanted`; all of them when the filter is absent. */
function anyOf<T, V>(records: T[], wanted: V[] | null, key: (record: T) => V): T[] {
    return wanted === null ? records : records.filter((record) => wanted.includes(key(record)));
}

const ACTIVITY_SEGMENTS: Record<string, DemoD4HActivityType> = {
    events: "Event",
    exercises: "Exercise",
    incidents: "Incident",
};

const CATALOGUE_LISTS: Record<string, readonly unknown[]> = {
    "equipment-categories": demoD4HEquipmentCategories,
    "equipment-brands": demoD4HEquipmentBrands,
    "equipment-models": demoD4HEquipmentModels,
    "equipment-locations": demoD4HEquipmentLocations,
};

/** An event/exercise/incident list, filtered the way D4H filters one. */
function activityList(activities: DemoD4HActivity[], query: URLSearchParams): Response {
    // `after` tests the end and `before` the start, so together they ask for an overlap.
    const after = time(query, "after");
    const before = time(query, "before");
    const startsAfter = time(query, "starts_after");

    return list(
        activities.filter((activity) => {
            const startsAt = Date.parse(activity.startsAt);
            const endsAt = Date.parse(activity.endsAt);
            return (
                (after === null || endsAt > after) &&
                (before === null || startsAt < before) &&
                (startsAfter === null || startsAt >= startsAfter)
            );
        }),
    );
}

function attendanceList(now: Date, query: URLSearchParams): Response {
    const memberIds = numbers(query, "member_id");
    const activityIds = numbers(query, "activity_id");
    const statuses = query.getAll("status");
    const startsBefore = time(query, "starts_before");
    const endsAfter = time(query, "ends_after");

    let records = demoD4HAttendance(now);
    records = anyOf(records, memberIds, (record) => record.member.id);
    records = anyOf(records, activityIds, (record) => record.activity.id);
    records = anyOf(records, statuses.length > 0 ? statuses : null, (record) => record.status);
    return list(
        records.filter(
            (record) =>
                (startsBefore === null || Date.parse(record.startsAt) < startsBefore) &&
                (endsAfter === null || Date.parse(record.endsAt) > endsAfter),
        ),
    );
}

function equipmentList(query: URLSearchParams): Response {
    const parentIds = numbers(query, "parent_id");
    const memberIds = numbers(query, "member_id");

    let items = demoD4HEquipmentItems;
    // `only_current` drops retired items only: INACTIVE stays in (live probe, 2026-10-22).
    if (query.get("only_current") === "true") {
        items = items.filter((item) => item.status !== "RETIRED");
    }
    items = anyOf(items, numbers(query, "id"), (item) => item.id);
    items = anyOf(items, numbers(query, "kind_id"), (item) => item.kind.id);
    items = anyOf(items, numbers(query, "model_id"), (item) => item.model?.id);
    // The container an item is directly in is the last of its `parents`.
    items = anyOf(items, parentIds, (item) => item.parents.at(-1)?.id);
    if (memberIds !== null) {
        items = items.filter(
            (item) =>
                item.location?.resourceType === "Member" &&
                item.location.id != null &&
                memberIds.includes(item.location.id),
        );
    }
    return list(items);
}

/** Route one request inside the demo team (`/v3/team/9100/…`), by method and the path after it. */
function routeTeamRequest(method: string, rest: string[], query: URLSearchParams): Response | null {
    const now = new Date();
    const [resource, id, ...extra] = rest;
    if (extra.length > 0) return null;
    const recordId = id === undefined ? undefined : Number(id);
    if (recordId !== undefined && !Number.isInteger(recordId)) return null;

    if (method === "GET") {
        if (resource === "organisations" && recordId !== undefined) {
            return recordId === DEMO_D4H_ORGANISATION.id
                ? json(200, DEMO_D4H_ORGANISATION)
                : notFound(`No organisation ${recordId}`);
        }
        if (resource === "teams" && recordId !== undefined) {
            return recordId === DEMO_D4H_TEAM.id
                ? json(200, DEMO_D4H_TEAM)
                : notFound(`No team ${recordId}`);
        }
        if (resource === "members") {
            if (recordId !== undefined) {
                const member = demoD4HMembers.find((m) => m.id === recordId);
                return member ? json(200, member) : notFound(`No member ${recordId}`);
            }
            let members = demoD4HMembers;
            const statuses = query.getAll("status");
            members = anyOf(members, statuses.length > 0 ? statuses : null, (m) => m.status);
            members = anyOf(members, numbers(query, "id"), (m) => m.id);
            return list(members);
        }
        if (resource === "attendance" && recordId === undefined) {
            return attendanceList(now, query);
        }
        if (resource in ACTIVITY_SEGMENTS) {
            // Each type has its own paths, so an exercise's id asked for under `events` 404s.
            const activities = demoD4HActivities(now).filter(
                (activity) => activity.resourceType === ACTIVITY_SEGMENTS[resource],
            );
            if (recordId === undefined) return activityList(activities, query);
            const activity = activities.find((a) => a.id === recordId);
            return activity
                ? json(200, activity)
                : notFound(`No ${ACTIVITY_SEGMENTS[resource].toLowerCase()} ${recordId}`);
        }
        if (resource === "equipment") {
            if (recordId === undefined) return equipmentList(query);
            const item = demoD4HEquipmentItems.find((i) => i.id === recordId);
            return item ? json(200, item) : notFound(`No equipment item ${recordId}`);
        }
        if (resource === "equipment-kinds" && recordId === undefined) {
            const types = query.getAll("type");
            return list(
                anyOf(demoD4HEquipmentKinds, types.length > 0 ? types : null, (k) => k.type),
            );
        }
        if (resource in CATALOGUE_LISTS && recordId === undefined) {
            return list([...CATALOGUE_LISTS[resource]]);
        }
    }

    if (resource === "equipment") {
        // Writes succeed and change nothing.
        if (method === "PATCH" && recordId !== undefined) {
            const item = demoD4HEquipmentItems.find((i) => i.id === recordId);
            return item ? json(200, item) : notFound(`No equipment item ${recordId}`);
        }
        if (method === "POST" && recordId === undefined) {
            return json(201, { id: nextCreatedId++ });
        }
    }

    return null;
}

/**
 * The fake D4H server: answer one request from the demo fixtures. Shaped as openapi-fetch's
 * `fetch` option (and the global `fetch`), so it can stand in for either.
 */
export async function demoD4HFetch(
    input: Request | string | URL,
    init?: RequestInit,
): Promise<Response> {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const segments = url.pathname.split("/").filter((segment) => segment !== "");

    let response: Response | null = null;
    try {
        if (segments[0] === "v3") {
            if (segments.length === 2 && segments[1] === "whoami" && request.method === "GET") {
                response = json(200, DEMO_D4H_WHOAMI);
            } else if (segments[1] === "team" && segments.length >= 4) {
                const teamId = Number(segments[2]);
                response =
                    teamId === DemoD4HIds.team
                        ? routeTeamRequest(request.method, segments.slice(3), url.searchParams)
                        : notFound(`No team ${segments[2]}`);
            }
        }
    } catch (error) {
        if (error instanceof BadQueryError) return badRequest(error.message);
        throw error;
    }

    if (response) return response;

    console.warn(`The demo D4H server has no route for ${request.method} ${url.pathname}`);
    return notFound(`The demo D4H server has no route for ${request.method} ${url.pathname}`);
}
