/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/admin/scripts
 */

import { Std } from "@/components/blocks/std";
import { DynamicMarker } from "@/components/dynamic-marker";

export const instant = true;

export default function AdminScripts_Page() {
    return (
        <Std.Page>
            <Std.IndexPage title="Admin Scripts" />
            <DynamicMarker />
        </Std.Page>
    );
}
