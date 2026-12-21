/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h/members/[member_id]/items/[item_id]
 */

import { Metadata } from "next";

import {
    D4HEquipmentItemPage,
    equipmentItemMetadata,
} from "@/app/(wrapper)/(authenticated)/teams/[slug]/d4h/_components/equipment-item-page";

type Props = PageProps<"/teams/[slug]/d4h/members/[member_id]/items/[item_id]">;

// No `export const instant = true` yet: the team layout still blocks on `requireTeam` until #487.

export async function generateMetadata(props: Props): Promise<Metadata> {
    return equipmentItemMetadata(await props.params);
}

/**
 * A D4H equipment item reached from a member's page. The same page as the team-level route, with
 * the member in the breadcrumbs. It still renders if the item has since moved to another holder.
 */
export default function Team_D4H_MemberEquipmentItem_Page(props: Props) {
    return <D4HEquipmentItemPage params={props.params} breadcrumbs={2} />;
}
