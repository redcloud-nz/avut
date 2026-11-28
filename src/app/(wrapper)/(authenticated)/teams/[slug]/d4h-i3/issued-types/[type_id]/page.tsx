/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /teams/[slug]/d4h-i3/issued-types/[type_id]
 */

import { Metadata } from "next";

import { Std } from "@/components/blocks/std";

// The team layout's title template adds the team's name.
export const metadata: Metadata = { title: "Issued Type" };

// Placeholder: the issued type's page replaces this.
export default function Team_D4HI3_IssuedType_Page() {
    return (
        <Std.ScrollContainer>
            <Std.IndexPage title="Issued Type" />
        </Std.ScrollContainer>
    );
}
