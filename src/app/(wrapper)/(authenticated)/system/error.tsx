/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /system
 */
"use client";

import { AppError } from "@/components/errors/app-error";

// Without this, an error here falls through to the root `src/app/error.tsx`, which sits above
// `system/layout.tsx` (which renders the scope's frame) and so renders without the
// Sidebar/NavBar.
export default function System_Error({ error }: { error: Error } & { digest?: string }) {
    return <AppError error={error} />;
}
