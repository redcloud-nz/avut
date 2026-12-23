/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes
 */

import { Hermes } from "@/components/blocks/hermes";
import { DynamicMarker } from "@/components/dynamic-marker";

export const instant = true;

export const metadata = {
    title: "Notes",
};

/**
 * Nothing to load: the notes layout's hole holds the gate and the list. The `DynamicMarker` is the
 * page's request-time part, which the org layout's `generateMetadata` needs.
 */
export default function Notes_Index_Page() {
    return (
        <>
            <Hermes.Placeholder>Select a note, or create a new one.</Hermes.Placeholder>
            <DynamicMarker />
        </>
    );
}
