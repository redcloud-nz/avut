/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { D4HEquipmentItemDetail } from "@/lib/schemas/d4h/equipment-item";

import {
    DemoD4HBrandIds,
    demoD4HEquipmentBrands,
    demoD4HEquipmentKinds,
    demoD4HEquipmentModels,
    DemoD4HKindIds,
    DemoD4HLocationIds,
    DemoD4HModelIds,
} from "./catalogue";
import { DemoD4HIds } from "./ids";

/** An item's status as D4H returns it on a GET, `RETIRED` included. */
type DemoItemStatus = "OPERATIONAL" | "UNSERVICEABLE" | "LOST" | "INACTIVE" | "RETIRED";

type ItemSpec = {
    kind: number;
    brand?: number;
    model?: number;
    status?: DemoItemStatus;
    serial?: string;
    notes?: string;
    /** The ref of the container the item is in. */
    parent?: string;
    /** The index into `PERSONNEL_NAMES` of the member it's issued to. */
    holder?: number;
    /** The equipment location it's kept at. */
    location?: number;
    isCritical?: boolean;
    datePurchased?: string;
    dateExpires?: string;
    dateRetired?: string;
};

const { mainStore, vehicleBay, trainingRoom } = DemoD4HLocationIds;
const K = DemoD4HKindIds;
const B = DemoD4HBrandIds;
const M = DemoD4HModelIds;

const helmet = { kind: K.helmet, brand: B.petzl, model: M.vertexBest, datePurchased: "2023-04-12" };
const headlamp = { kind: K.headlamp, brand: B.petzl, model: M.tikka, datePurchased: "2024-02-20" };
const radio = { kind: K.radio, brand: B.motorola, model: M.dp4400e, datePurchased: "2022-09-01" };
const firstAidKit = {
    kind: K.firstAidKit,
    brand: B.stJohn,
    model: M.workplaceKit,
    dateExpires: "2027-03-31",
};

/**
 * The demo team's equipment, in ref order: `EK-001` is `specs[0]`, with id `DemoD4HIds.itemBase`.
 * Containers come before what they hold.
 */
const specs: ItemSpec[] = [
    // Containers
    {
        kind: K.responseVehicle,
        brand: B.toyota,
        model: M.hilux,
        serial: "JTEBH3FJ70K123456",
        location: vehicleBay,
        isCritical: true,
        datePurchased: "2021-08-15",
    }, // EK-001
    { kind: K.trailer, serial: "TRL-4471", location: vehicleBay, datePurchased: "2020-11-02" }, // EK-002
    { kind: K.rescueKitBag, parent: "EK-001", notes: "Lives behind the driver's seat." }, // EK-003
    { kind: K.rescueKitBag, parent: "EK-002" }, // EK-004
    { kind: K.rescueKitBag, location: mainStore }, // EK-005

    // Rescue and medical kit, mostly packed in the containers
    { kind: K.rope, serial: "RP-2201", parent: "EK-003", datePurchased: "2022-01-10" }, // EK-006
    { kind: K.rope, serial: "RP-2202", parent: "EK-004", datePurchased: "2022-01-10" }, // EK-007
    {
        kind: K.rope,
        serial: "RP-1907",
        location: mainStore,
        status: "UNSERVICEABLE",
        notes: "Sheath damaged on the October exercise. Awaiting inspection.",
    }, // EK-008
    { ...firstAidKit, parent: "EK-003" }, // EK-009
    { ...firstAidKit, parent: "EK-004" }, // EK-010
    { ...firstAidKit, parent: "EK-001", isCritical: true }, // EK-011
    { kind: K.bandagePack, parent: "EK-009" }, // EK-012
    { kind: K.bandagePack, parent: "EK-010" }, // EK-013

    // Helmets
    { ...helmet, serial: "HM-0101", holder: 0 }, // EK-014
    { ...helmet, serial: "HM-0102", holder: 1 }, // EK-015
    { ...helmet, serial: "HM-0103", holder: 2 }, // EK-016
    { ...helmet, serial: "HM-0104", holder: 3 }, // EK-017
    { ...helmet, serial: "HM-0105", holder: 4 }, // EK-018
    { ...helmet, serial: "HM-0106", holder: 5 }, // EK-019
    { ...helmet, serial: "HM-0107", holder: 6 }, // EK-020
    { ...helmet, serial: "HM-0108", location: mainStore }, // EK-021
    {
        ...helmet,
        serial: "HM-0001",
        status: "RETIRED",
        location: mainStore,
        datePurchased: "2015-05-01",
        dateRetired: "2025-05-01",
        notes: "Past its ten-year life.",
    }, // EK-022

    // Headlamps
    { ...headlamp, serial: "HL-301", holder: 0 }, // EK-023
    { ...headlamp, serial: "HL-302", holder: 1 }, // EK-024
    { ...headlamp, serial: "HL-303", holder: 2 }, // EK-025
    { ...headlamp, serial: "HL-304", holder: 7 }, // EK-026
    { ...headlamp, serial: "HL-305", holder: 8 }, // EK-027
    {
        ...headlamp,
        serial: "HL-306",
        holder: 10,
        status: "LOST",
        notes: "Not returned after the flood callout.",
    }, // EK-028
    { ...headlamp, serial: "HL-307", location: trainingRoom }, // EK-029

    // Radios and batteries
    { ...radio, serial: "MT-7781", holder: 0, isCritical: true }, // EK-030
    { ...radio, serial: "MT-7782", holder: 1, isCritical: true }, // EK-031
    { ...radio, serial: "MT-7783", holder: 3 }, // EK-032
    { ...radio, serial: "MT-7784", parent: "EK-001" }, // EK-033
    { ...radio, serial: "MT-7785", parent: "EK-001" }, // EK-034
    {
        ...radio,
        serial: "MT-7701",
        location: mainStore,
        status: "INACTIVE",
        notes: "Kept as a spare for parts.",
    }, // EK-035
    { kind: K.radioBattery, parent: "EK-005" }, // EK-036
    { kind: K.radioBattery, parent: "EK-005" }, // EK-037

    // Hi-vis vests
    { kind: K.hiVisVest, holder: 11 }, // EK-038
    { kind: K.hiVisVest, holder: 12 }, // EK-039
    { kind: K.hiVisVest, location: trainingRoom, status: "UNSERVICEABLE" }, // EK-040
    { kind: K.hiVisVest, location: mainStore }, // EK-041

    // Shared stock
    { kind: K.sandbags, location: mainStore, notes: "Pallet of 200, held for the region." }, // EK-042
];

function itemRef(index: number): string {
    return `EK-${String(index + 1).padStart(3, "0")}`;
}

/** The demo team's equipment items, each in the shape of the single-item GET. */
export const demoD4HEquipmentItems: D4HEquipmentItemDetail[] = [];

for (const [index, spec] of specs.entries()) {
    const ref = itemRef(index);
    const kind = demoD4HEquipmentKinds.find((k) => k.id === spec.kind)!;
    const brand = demoD4HEquipmentBrands.find((b) => b.id === spec.brand);
    const model = demoD4HEquipmentModels.find((m) => m.id === spec.model);

    // A container's chain comes first, outermost first, then the container itself.
    const parentItem = spec.parent
        ? demoD4HEquipmentItems.find((item) => item.ref === spec.parent)!
        : undefined;
    const parents = parentItem
        ? [...parentItem.parents, { id: parentItem.id, ref: parentItem.ref }]
        : [];

    const location =
        spec.holder !== undefined
            ? { resourceType: "Member", id: DemoD4HIds.member(spec.holder) }
            : spec.location !== undefined
              ? { resourceType: "EquipmentLocation", id: spec.location }
              : null;

    demoD4HEquipmentItems.push({
        id: DemoD4HIds.itemBase + index,
        ref,
        status: spec.status ?? "OPERATIONAL",
        serial: spec.serial ?? null,
        owner: { resourceType: "Team", id: DemoD4HIds.team },
        category: { resourceType: "EquipmentCategory", id: kind.category.id },
        kind: { resourceType: "EquipmentKind", id: kind.id, title: kind.title },
        brand: brand
            ? { resourceType: "EquipmentBrand", id: brand.id, title: brand.title }
            : { resourceType: "EquipmentBrand", id: null },
        model: model ? { resourceType: "EquipmentModel", id: model.id, title: model.title } : null,
        notes: spec.notes ?? "",
        parents,
        dateExpires: spec.dateExpires ?? null,
        dateFirstUse: null,
        dateManufactured: null,
        datePurchased: spec.datePurchased ?? null,
        dateRetired: spec.dateRetired ?? null,
        dateWarranty: null,
        isCritical: spec.isCritical ?? false,
        isMonitor: false,
        barcode: null,
        retiredReason:
            spec.status === "RETIRED" ? { id: null, resourceType: "EquipmentRetiredReason" } : null,
        location,
    });
}
