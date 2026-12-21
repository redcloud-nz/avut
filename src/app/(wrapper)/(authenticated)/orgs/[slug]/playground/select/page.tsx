/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/playground/select
 */

import { Suspense } from "react";

import { Std } from "@/components/blocks/std";

import { Harness_Skeleton } from "../_components/harness-skeleton";
import { requirePlayground } from "../_components/require-playground";

import { Select_Sandbox } from "./sandbox";

export const instant = true;

export default function Playground_Select_Page() {
    return (
        <Std.Page>
            <Suspense fallback={<Harness_Skeleton title="Select" />}>
                <SelectLoader />
            </Suspense>
        </Std.Page>
    );
}

/** The flag gate; the sandbox loads nothing on the server. */
async function SelectLoader() {
    await requirePlayground();
    return <Select_Sandbox />;
}
