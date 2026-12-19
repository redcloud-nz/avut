/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { connection } from "next/server";
import { Suspense } from "react";

async function Connection() {
    await connection();
    return null;
}

/**
 * Renders nothing, but tells Next the page streams at request time on purpose. For a page with no
 * request-time part of its own: its scope layout's `generateMetadata` reads `params`, and metadata
 * that reads request data on an otherwise fully static page blocks the navigation (instant
 * validation reports a "Blocking Route"). See "With Cache Components" in
 * `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md`.
 */
export function DynamicMarker() {
    return (
        <Suspense>
            <Connection />
        </Suspense>
    );
}
