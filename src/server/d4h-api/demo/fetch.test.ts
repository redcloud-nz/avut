/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { demoD4HActivities } from "@/lib/demo/d4h/activities";
import { DemoD4HKindIds, DemoD4HModelIds } from "@/lib/demo/d4h/catalogue";
import { demoD4HEquipmentItems } from "@/lib/demo/d4h/equipment";
import { DemoD4HIds } from "@/lib/demo/d4h/ids";
import { demoD4HMembers } from "@/lib/demo/d4h/members";
import { demoD4HProviderMetadata } from "@/lib/demo/d4h/organisation";
import type { D4HAccessToken_ServerOnly } from "@/lib/schemas/d4h-access-token";
import { ProviderCredentialId } from "@/lib/schemas/provider-credential";

import {
    computeD4HTokenMetadata,
    fetchD4HCurrentTeamMembers,
    fetchD4HExercisesStartingBetween,
    fetchD4HMember,
    fetchD4HMemberAttendance,
    fetchD4HMembersByIds,
    fetchD4HRequestedAttendance,
    fetchD4HWhoami,
} from "../client";
import {
    createD4HEquipmentItem,
    fetchD4HEquipmentItem,
    fetchD4HEquipmentItemContents,
    fetchD4HEquipmentItemsByKind,
    fetchD4HEquipmentItemsByModel,
    fetchD4HTeamEquipmentCatalogue,
    fetchD4HTeamEquipmentItems,
    patchD4HEquipmentItem,
} from "../equipment";

import { demoD4HFetch } from "./fetch";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn(), revalidateTag: vi.fn() }));

// `getD4HAccessToken`'s module pulls in Prisma and the settings cache, neither of which the
// accessor touches.
vi.mock("@/server/prisma", () => ({ default: {} }));
vi.mock("@/server/encrypt", () => ({ decryptDBValue: (value: string) => value }));
vi.mock("@/server/cache/organization-settings", () => ({ getOrganizationSettings: vi.fn() }));

/** 1pm on 12 December in Auckland (NZDT, UTC+13). */
const NOW = new Date("2026-12-12T00:00:00Z");

const TEAM = DemoD4HIds.team;
const BASE = "https://api.d4h.demo.invalid";

type ListBody = { results: Record<string, unknown>[]; page: number; totalSize: number };

async function get(path: string): Promise<Response> {
    return demoD4HFetch(new Request(`${BASE}${path}`));
}

async function getList(path: string): Promise<ListBody> {
    const response = await get(path);
    expect(response.status).toBe(200);
    return (await response.json()) as ListBody;
}

async function ids(path: string): Promise<number[]> {
    return (await getList(path)).results.map((record) => record.id as number);
}

function itemId(ref: string): number {
    return demoD4HEquipmentItems.find((item) => item.ref === ref)!.id;
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

describe("demoD4HFetch", () => {
    describe("routes", () => {
        it("answers whoami", async () => {
            const response = await get("/v3/whoami");
            expect(response.status).toBe(200);
            expect(response.statusText).toBe("OK");
            expect(response.headers.get("Content-Type")).toContain("application/json");
            const body = await response.json();
            expect(body.members[0].id).toBe(DemoD4HIds.member(0));
        });

        it("answers the organisation, and 404s an unknown one", async () => {
            const response = await get(`/v3/team/${TEAM}/organisations/${DemoD4HIds.organisation}`);
            expect((await response.json()).title).toBe("Erehwon Civil Defence");
            const missing = await get(`/v3/team/${TEAM}/organisations/1`);
            expect(missing.status).toBe(404);
            expect(missing.statusText).toBe("Not Found");
        });

        it("answers the team", async () => {
            const response = await get(`/v3/team/${TEAM}/teams/${TEAM}`);
            expect((await response.json()).subdomain).toBe("erehwon-demo");
        });

        it("answers the member list as a D4H list", async () => {
            const body = await getList(`/v3/team/${TEAM}/members?size=10000`);
            expect(body.results).toHaveLength(demoD4HMembers.length);
            expect(body.page).toBe(0);
            expect(body.totalSize).toBe(demoD4HMembers.length);
        });

        it("answers one member, and 404s an unknown one", async () => {
            const response = await get(`/v3/team/${TEAM}/members/${DemoD4HIds.member(3)}`);
            expect((await response.json()).name).toBe(demoD4HMembers[3].name);
            expect((await get(`/v3/team/${TEAM}/members/1`)).status).toBe(404);
        });

        it("answers each activity type's detail only under its own path", async () => {
            const activities = demoD4HActivities(NOW);
            const exercise = activities.find((a) => a.resourceType === "Exercise")!;
            const event = activities.find((a) => a.resourceType === "Event")!;
            const incident = activities.find((a) => a.resourceType === "Incident")!;

            expect((await get(`/v3/team/${TEAM}/exercises/${exercise.id}`)).status).toBe(200);
            expect((await get(`/v3/team/${TEAM}/events/${event.id}`)).status).toBe(200);
            expect((await get(`/v3/team/${TEAM}/incidents/${incident.id}`)).status).toBe(200);
            expect((await get(`/v3/team/${TEAM}/events/${exercise.id}`)).status).toBe(404);
        });

        it("answers an equipment item, and 404s an unknown one", async () => {
            const response = await get(`/v3/team/${TEAM}/equipment/${itemId("EK-014")}`);
            expect((await response.json()).serial).toBe("HM-0101");
            expect((await get(`/v3/team/${TEAM}/equipment/1`)).status).toBe(404);
        });

        it.each([
            "equipment-categories",
            "equipment-kinds",
            "equipment-brands",
            "equipment-models",
            "equipment-locations",
        ])("answers %s", async (resource) => {
            expect((await getList(`/v3/team/${TEAM}/${resource}`)).results.length).toBeGreaterThan(
                0,
            );
        });

        it("404s an unknown path, and warns naming it", async () => {
            const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

            const response = await get(`/v3/team/${TEAM}/vehicles`);

            expect(response.status).toBe(404);
            expect(warn).toHaveBeenCalledWith(expect.stringContaining(`/v3/team/${TEAM}/vehicles`));
        });

        it("404s another team", async () => {
            expect((await get(`/v3/team/1/members`)).status).toBe(404);
        });

        it("answers a bad date filter with a 400", async () => {
            const response = await get(`/v3/team/${TEAM}/events?after=yesterday`);
            expect(response.status).toBe(400);
            expect(response.statusText).toBe("Bad Request");
        });
    });

    describe("filters", () => {
        it("narrows members by status (any of) and id (any of)", async () => {
            const retired = await getList(`/v3/team/${TEAM}/members?status=RETIRED`);
            expect(retired.results.map((m) => m.status)).toEqual(["RETIRED"]);

            const current = await getList(
                `/v3/team/${TEAM}/members?status=OPERATIONAL&status=NON_OPERATIONAL`,
            );
            expect(current.results).toHaveLength(demoD4HMembers.length - 1);

            const [a, b] = [DemoD4HIds.member(1), DemoD4HIds.member(4)];
            expect(await ids(`/v3/team/${TEAM}/members?id=${a}&id=${b}`)).toEqual([a, b]);
        });

        it("narrows events with after (ends after) and before (starts before) to an overlap", async () => {
            // 10am to 8pm today, Auckland time: EV-05 (9am–9pm) overlaps, nothing else does.
            const after = "2026-12-11T21:00:00Z";
            const before = "2026-12-12T07:00:00Z";
            const body = await getList(
                `/v3/team/${TEAM}/events?after=${after}&before=${before}&size=250`,
            );
            expect(body.results.map((a) => a.reference)).toEqual(["EV-05"]);

            // The exercise at 6:30pm starts before 8pm too.
            const exercises = await getList(
                `/v3/team/${TEAM}/exercises?after=${after}&before=${before}`,
            );
            expect(exercises.results.map((a) => a.reference)).toEqual(["EX-05"]);
        });

        it("treats before as exclusive and starts_after as inclusive", async () => {
            const ex05 = demoD4HActivities(NOW).find((a) => a.reference === "EX-05")!;

            const before = await getList(`/v3/team/${TEAM}/exercises?before=${ex05.startsAt}`);
            expect(before.results.map((a) => a.reference)).not.toContain("EX-05");

            const startsAfter = await getList(
                `/v3/team/${TEAM}/exercises?starts_after=${ex05.startsAt}`,
            );
            expect(startsAfter.results.map((a) => a.reference)).toEqual([
                "EX-05",
                "EX-06",
                "EX-07",
                "EX-08",
            ]);
        });

        it("narrows attendance by member, activity, status and overlap", async () => {
            const harriet = DemoD4HIds.member(0);
            const mine = await getList(`/v3/team/${TEAM}/attendance?member_id=${harriet}`);
            expect(mine.results.every((a) => (a.member as { id: number }).id === harriet)).toBe(
                true,
            );

            const today = await getList(
                `/v3/team/${TEAM}/attendance?member_id=${harriet}&starts_before=2026-12-12T11:00:00Z&ends_after=2026-12-11T11:00:00Z`,
            );
            const activities = demoD4HActivities(NOW);
            const todayIds = activities
                .filter((a) => a.reference === "EV-05" || a.reference === "EX-05")
                .map((a) => a.id);
            expect(today.results.map((a) => (a.activity as { id: number }).id)).toEqual(todayIds);

            const upcoming = activities
                .filter(
                    (a) => a.resourceType === "Exercise" && Date.parse(a.startsAt) > NOW.getTime(),
                )
                .map((a) => a.id);
            const requested = await getList(
                `/v3/team/${TEAM}/attendance?${upcoming.map((id) => `activity_id=${id}`).join("&")}&status=REQUESTED`,
            );
            expect(requested.results.length).toBeGreaterThan(0);
            for (const record of requested.results) {
                expect(record.status).toBe("REQUESTED");
                expect(upcoming).toContain((record.activity as { id: number }).id);
            }
        });

        it("only_current drops retired items and keeps inactive ones", async () => {
            const all = await ids(`/v3/team/${TEAM}/equipment`);
            const current = await ids(`/v3/team/${TEAM}/equipment?only_current=true`);

            expect(all).toContain(itemId("EK-022"));
            expect(current).not.toContain(itemId("EK-022"));
            expect(current).toContain(itemId("EK-035"));
            expect(current).toHaveLength(all.length - 1);
        });

        it("narrows equipment to what's directly in a container with parent_id", async () => {
            expect(await ids(`/v3/team/${TEAM}/equipment?parent_id=${itemId("EK-001")}`)).toEqual(
                ["EK-003", "EK-011", "EK-033", "EK-034"].map(itemId),
            );
        });

        it("narrows equipment by kind, model, id and holder", async () => {
            const helmets = await getList(
                `/v3/team/${TEAM}/equipment?kind_id=${DemoD4HKindIds.helmet}&kind_id=${DemoD4HKindIds.rope}`,
            );
            const wanted: number[] = [DemoD4HKindIds.helmet, DemoD4HKindIds.rope];
            expect(
                helmets.results.every((item) => wanted.includes((item.kind as { id: number }).id)),
            ).toBe(true);
            expect(helmets.results).toHaveLength(12);

            const radios = await getList(
                `/v3/team/${TEAM}/equipment?model_id=${DemoD4HModelIds.dp4400e}`,
            );
            expect(radios.results).toHaveLength(6);

            expect(
                await ids(
                    `/v3/team/${TEAM}/equipment?id=${itemId("EK-002")}&id=${itemId("EK-007")}`,
                ),
            ).toEqual([itemId("EK-002"), itemId("EK-007")]);

            expect(
                await ids(`/v3/team/${TEAM}/equipment?member_id=${DemoD4HIds.member(0)}`),
            ).toEqual(["EK-014", "EK-023", "EK-030"].map(itemId));
        });

        it("narrows kinds by type", async () => {
            const supplies = await getList(`/v3/team/${TEAM}/equipment-kinds?type=SUPPLY`);
            expect(supplies.results.length).toBeGreaterThan(0);
            expect(supplies.results.every((kind) => kind.type === "SUPPLY")).toBe(true);
        });
    });

    describe("writes", () => {
        it("answers a PATCH with the unchanged item, and changes nothing", async () => {
            const path = `/v3/team/${TEAM}/equipment/${itemId("EK-014")}`;
            const before = await (await get(path)).json();

            const response = await demoD4HFetch(
                new Request(`${BASE}${path}`, {
                    method: "PATCH",
                    body: JSON.stringify({ notes: "Changed" }),
                    headers: { "Content-Type": "application/json" },
                }),
            );

            expect(response.status).toBe(200);
            expect(await response.json()).toEqual(before);
            expect(await (await get(path)).json()).toEqual(before);
        });

        it("answers a POST with a new id that a later GET doesn't find", async () => {
            const listBefore = await ids(`/v3/team/${TEAM}/equipment`);

            const response = await demoD4HFetch(
                new Request(`${BASE}/v3/team/${TEAM}/equipment`, {
                    method: "POST",
                    body: JSON.stringify({ kindId: DemoD4HKindIds.helmet }),
                    headers: { "Content-Type": "application/json" },
                }),
            );

            expect(response.status).toBe(201);
            expect(response.statusText).toBe("Created");
            const { id } = (await response.json()) as { id: number };
            expect((await get(`/v3/team/${TEAM}/equipment/${id}`)).status).toBe(404);
            expect(await ids(`/v3/team/${TEAM}/equipment`)).toEqual(listBefore);
        });
    });
});

describe("the D4H helpers with a demo token", () => {
    const token: D4HAccessToken_ServerOnly = {
        id: ProviderCredentialId.create(),
        organizationId: null,
        userId: null,
        label: "Demo D4H",
        access: "ReadWrite",
        serverCode: "demo",
        token: "demo-token",
        metadata: demoD4HProviderMetadata(),
    };

    beforeEach(() => {
        // Nothing may leave the process.
        vi.stubGlobal(
            "fetch",
            vi.fn(() => {
                throw new Error("The demo token reached the network");
            }),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("answers the client helpers from the fixtures", async () => {
        const whoami = await fetchD4HWhoami(token);
        expect(whoami.members[0].id).toBe(DemoD4HIds.member(0));

        const metadata = await computeD4HTokenMetadata(token, whoami);
        expect(metadata.d4HOrganisations[0].title).toBe("Erehwon Civil Defence");

        expect(await fetchD4HCurrentTeamMembers(token, TEAM)).toHaveLength(
            demoD4HMembers.length - 1,
        );
        expect((await fetchD4HMember(token, TEAM, DemoD4HIds.member(2)))?.name).toBe(
            demoD4HMembers[2].name,
        );
        expect(await fetchD4HMember(token, TEAM, 1)).toBeNull();
        expect(
            (await fetchD4HMembersByIds(token, TEAM, [DemoD4HIds.member(5)])).map((m) => m.id),
        ).toEqual([DemoD4HIds.member(5)]);

        const attendance = await fetchD4HMemberAttendance(token, TEAM, {
            memberId: DemoD4HIds.member(0),
            startsBefore: "2026-12-12T11:00:00Z",
            endsAfter: "2026-12-11T11:00:00Z",
        });
        expect(attendance).toHaveLength(2);

        const exercises = await fetchD4HExercisesStartingBetween(token, TEAM, {
            startsAfter: NOW,
            startsBefore: new Date("2027-01-31T00:00:00Z"),
        });
        expect(exercises.map((a) => a.reference)).toEqual(["EX-05", "EX-06", "EX-07", "EX-08"]);

        const requested = await fetchD4HRequestedAttendance(
            token,
            TEAM,
            exercises.map((a) => a.id),
        );
        expect(requested.length).toBeGreaterThan(0);
        expect(requested.every((a) => a.status === "REQUESTED")).toBe(true);
    });

    it("answers the equipment helpers from the fixtures", async () => {
        expect((await fetchD4HEquipmentItem(token, TEAM, itemId("EK-001")))?.ref).toBe("EK-001");
        expect(await fetchD4HEquipmentItem(token, TEAM, 1)).toBeNull();

        const items = await fetchD4HTeamEquipmentItems(token, TEAM);
        expect(items).toHaveLength(demoD4HEquipmentItems.length - 1);

        expect(await fetchD4HEquipmentItemContents(token, TEAM, itemId("EK-003"))).toHaveLength(2);
        expect(
            await fetchD4HEquipmentItemsByKind(token, TEAM, DemoD4HKindIds.headlamp),
        ).toHaveLength(7);
        expect(
            await fetchD4HEquipmentItemsByModel(token, TEAM, DemoD4HModelIds.vertexBest),
        ).toHaveLength(8);

        const catalogue = await fetchD4HTeamEquipmentCatalogue(token, TEAM, token.metadata);
        expect(catalogue.kinds.find((k) => k.id === DemoD4HKindIds.sandbags)?.owner.title).toBe(
            "Erehwon Civil Defence",
        );

        await expect(
            patchD4HEquipmentItem(token, TEAM, itemId("EK-014"), { notes: "Changed" }),
        ).resolves.toBeUndefined();
        const created = await createD4HEquipmentItem(token, TEAM, {
            categoryId: 9300,
            kindId: DemoD4HKindIds.helmet,
            memberId: DemoD4HIds.member(0),
        });
        expect(created).toBeGreaterThanOrEqual(99_000);
        expect(fetch).not.toHaveBeenCalled();
    });
});
