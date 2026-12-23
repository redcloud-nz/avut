/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/playground/bottom-sheet
 */

import { Suspense } from "react";

import { Std } from "@/components/blocks/std";

import { Harness_Skeleton } from "../_components/harness-skeleton";
import { requirePlayground } from "../_components/require-playground";

import { BottomSheet_Sandbox } from "./sandbox";

export const instant = true;

export default function Playground_BottomSheet_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<Harness_Skeleton title="Dialogues on mobile" />}>
                <BottomSheetLoader />
            </Suspense>
        </Std.Page>
    );
}

/** The flag gate; the sandbox loads nothing on the server. */
async function BottomSheetLoader() {
    await requirePlayground();
    return <BottomSheet_Sandbox />;
}
