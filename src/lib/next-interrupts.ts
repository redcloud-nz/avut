/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * Next's navigation interrupts, recognised by their `digest`. The digest is what survives when a
 * Server Component's promise rejects with one and a client component reads it with `use()`. Next
 * doesn't export these checks publicly (only `unstable_rethrow`, which rethrows every interrupt),
 * so a boundary that must let a redirect through but keep catching a 404 checks the digest itself.
 */

function digestOf(error: unknown): string | undefined {
    if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
    return typeof error.digest === "string" ? error.digest : undefined;
}

/** Whether `error` is a `redirect()` (or `permanentRedirect()`) interrupt. */
export function isRedirectInterrupt(error: unknown): boolean {
    return digestOf(error)?.startsWith("NEXT_REDIRECT;") ?? false;
}

/** Whether `error` is a `notFound()`, `forbidden()` or `unauthorized()` interrupt. */
export function isHttpAccessInterrupt(error: unknown): boolean {
    return digestOf(error)?.startsWith("NEXT_HTTP_ERROR_FALLBACK;") ?? false;
}
