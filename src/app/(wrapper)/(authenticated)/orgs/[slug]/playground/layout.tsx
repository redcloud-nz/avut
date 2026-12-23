/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/playground
 */

export const metadata = {
    title: "Playground",
};

// Awaits nothing, so each page's static frame paints at once. The `playground` flag gate is
// `requirePlayground()` (`_components/require-playground.ts`), the first await in every page's
// loader, inside the page's `<Suspense>`. A loader per page rather than one hole here: a
// `<Suspense>` in the layout would hide every page's own frame behind a single fallback. No
// `requireOrganization` either; the procedures each page calls are the access check (#212).
export default function Playground_Layout(props: LayoutProps<"/orgs/[slug]/playground">) {
    return props.children;
}
