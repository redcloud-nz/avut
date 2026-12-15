/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import * as z from "zod";

import type { D4HEquipmentBrand } from "@/lib/schemas/d4h/equipment-brand";
import type { D4HEquipmentCategory } from "@/lib/schemas/d4h/equipment-category";
import type { D4HEquipmentKind } from "@/lib/schemas/d4h/equipment-kind";
import type { D4HEquipmentModel } from "@/lib/schemas/d4h/equipment-model";

import { DemoD4HIds } from "./ids";

// The equipment catalogue as D4H's list endpoints answer it: owners carry only a type and id.
// Everything is owned by the demo team except the shared-stock category and its kind, which the
// organisation owns.

type RawCategory = z.input<typeof D4HEquipmentCategory.inputSchema>;
type RawKind = z.input<typeof D4HEquipmentKind.inputSchema>;
type RawBrand = z.input<typeof D4HEquipmentBrand.inputSchema>;
type RawModel = z.input<typeof D4HEquipmentModel.inputSchema>;

/** A location as `GET …/equipment-locations` answers it, kept to the fields worth showing. */
export type DemoD4HEquipmentLocation = {
    id: number;
    resourceType: "EquipmentLocation";
    title: string;
    description: string;
    owner: { id: number; resourceType: "Team" };
    createdAt: string;
    updatedAt: string;
    archivedAt: null;
};

const CREATED_AT = "2024-03-01T00:00:00Z";
const UPDATED_AT = "2025-06-15T00:00:00Z";

const TEAM_OWNER = { id: DemoD4HIds.team, resourceType: "Team" } as const;
const ORGANISATION_OWNER = { id: DemoD4HIds.organisation, resourceType: "Organisation" } as const;

/** Category ids, `9300…`. */
export const DemoD4HCategoryIds = {
    ppe: 9300,
    communications: 9301,
    rescue: 9302,
    medical: 9303,
    vehicles: 9304,
    sharedStock: 9305,
} as const;

/** Kind ids, `9310…`. */
export const DemoD4HKindIds = {
    helmet: 9310,
    headlamp: 9311,
    hiVisVest: 9312,
    radio: 9313,
    radioBattery: 9314,
    rope: 9315,
    rescueKitBag: 9316,
    firstAidKit: 9317,
    bandagePack: 9318,
    responseVehicle: 9319,
    trailer: 9320,
    sandbags: 9321,
} as const;

/** Brand ids, `9330…`. */
export const DemoD4HBrandIds = {
    petzl: 9330,
    motorola: 9331,
    toyota: 9332,
    stJohn: 9333,
} as const;

/** Model ids, `9340…`. */
export const DemoD4HModelIds = {
    vertexBest: 9340,
    tikka: 9341,
    dp4400e: 9342,
    hilux: 9343,
    workplaceKit: 9344,
} as const;

/** Location ids, `9400…`. */
export const DemoD4HLocationIds = {
    mainStore: 9400,
    vehicleBay: 9401,
    trainingRoom: 9402,
} as const;

function category(
    id: number,
    title: string,
    owner: RawCategory["owner"] = TEAM_OWNER,
): RawCategory {
    return {
        id,
        resourceType: "EquipmentCategory",
        title,
        owner,
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
    };
}

export const demoD4HEquipmentCategories: RawCategory[] = [
    category(DemoD4HCategoryIds.ppe, "Personal Protective Equipment"),
    category(DemoD4HCategoryIds.communications, "Communications"),
    category(DemoD4HCategoryIds.rescue, "Rescue Equipment"),
    category(DemoD4HCategoryIds.medical, "Medical"),
    category(DemoD4HCategoryIds.vehicles, "Vehicles & Trailers"),
    category(DemoD4HCategoryIds.sharedStock, "CDEM Shared Stock", ORGANISATION_OWNER),
];

function kind(
    id: number,
    title: string,
    categoryId: number,
    type: RawKind["type"],
    owner: RawKind["owner"] = TEAM_OWNER,
): RawKind {
    const cat = demoD4HEquipmentCategories.find((c) => c.id === categoryId)!;
    return {
        id,
        resourceType: "EquipmentKind",
        title,
        category: { id: cat.id, resourceType: "EquipmentCategory", title: cat.title },
        type,
        owner,
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
    };
}

export const demoD4HEquipmentKinds: RawKind[] = [
    kind(DemoD4HKindIds.helmet, "Helmet", DemoD4HCategoryIds.ppe, "EQUIPMENT"),
    kind(DemoD4HKindIds.headlamp, "Headlamp", DemoD4HCategoryIds.ppe, "EQUIPMENT"),
    kind(DemoD4HKindIds.hiVisVest, "Hi-Vis Vest", DemoD4HCategoryIds.ppe, "EQUIPMENT"),
    kind(DemoD4HKindIds.radio, "Handheld Radio", DemoD4HCategoryIds.communications, "EQUIPMENT"),
    kind(DemoD4HKindIds.radioBattery, "Radio Battery", DemoD4HCategoryIds.communications, "SUPPLY"),
    kind(DemoD4HKindIds.rope, "Static Rope 50m", DemoD4HCategoryIds.rescue, "EQUIPMENT"),
    kind(DemoD4HKindIds.rescueKitBag, "Rescue Kit Bag", DemoD4HCategoryIds.rescue, "EQUIPMENT"),
    kind(DemoD4HKindIds.firstAidKit, "First Aid Kit", DemoD4HCategoryIds.medical, "EQUIPMENT"),
    kind(DemoD4HKindIds.bandagePack, "Bandage Pack", DemoD4HCategoryIds.medical, "SUPPLY"),
    kind(
        DemoD4HKindIds.responseVehicle,
        "Response Vehicle",
        DemoD4HCategoryIds.vehicles,
        "VEHICLE",
    ),
    kind(DemoD4HKindIds.trailer, "Equipment Trailer", DemoD4HCategoryIds.vehicles, "VEHICLE"),
    kind(
        DemoD4HKindIds.sandbags,
        "Sandbags",
        DemoD4HCategoryIds.sharedStock,
        "SUPPLY",
        ORGANISATION_OWNER,
    ),
];

function brand(id: number, title: string): RawBrand {
    return {
        id,
        resourceType: "EquipmentBrand",
        owner: TEAM_OWNER,
        title,
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
    };
}

export const demoD4HEquipmentBrands: RawBrand[] = [
    brand(DemoD4HBrandIds.petzl, "Petzl"),
    brand(DemoD4HBrandIds.motorola, "Motorola"),
    brand(DemoD4HBrandIds.toyota, "Toyota"),
    brand(DemoD4HBrandIds.stJohn, "St John"),
];

function model(id: number, title: string, brandId: number): RawModel {
    return {
        id,
        resourceType: "EquipmentModel",
        title,
        owner: TEAM_OWNER,
        brand: { id: brandId, resourceType: "EquipmentBrand" },
        updatedAt: UPDATED_AT,
    };
}

export const demoD4HEquipmentModels: RawModel[] = [
    model(DemoD4HModelIds.vertexBest, "Vertex Best", DemoD4HBrandIds.petzl),
    model(DemoD4HModelIds.tikka, "Tikka", DemoD4HBrandIds.petzl),
    model(DemoD4HModelIds.dp4400e, "DP4400e", DemoD4HBrandIds.motorola),
    model(DemoD4HModelIds.hilux, "Hilux", DemoD4HBrandIds.toyota),
    model(DemoD4HModelIds.workplaceKit, "Workplace Kit", DemoD4HBrandIds.stJohn),
];

function location(id: number, title: string, description: string): DemoD4HEquipmentLocation {
    return {
        id,
        resourceType: "EquipmentLocation",
        title,
        description,
        owner: TEAM_OWNER,
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
        archivedAt: null,
    };
}

export const demoD4HEquipmentLocations: DemoD4HEquipmentLocation[] = [
    location(DemoD4HLocationIds.mainStore, "Main Store", "The shelves at the back of the shed."),
    location(DemoD4HLocationIds.vehicleBay, "Vehicle Bay", "Where the ute and trailer live."),
    location(DemoD4HLocationIds.trainingRoom, "Training Room", "Kit kept out for training nights."),
];
