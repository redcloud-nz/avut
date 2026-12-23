/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/notes
 */

import { ReactNode, Suspense } from "react";

import { Hermes } from "@/components/blocks/hermes";
import { NotesPanes_Skeleton } from "@/components/notes/notes-skeleton";
import { OrganizationModuleGate } from "@/components/organization-module-gate";
import { OrgNotes_List } from "@/modules/notes/components/org-notes-list";
import { isOrganizationModuleUsable } from "@/server/module-flags";
import { requireOrganization } from "@/server/organization-access";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

/** The index page's placeholder, which the skeleton's detail pane shows on the index route. */
const INDEX_PLACEHOLDER = "Select a note, or create a new one.";

/**
 * The notes frame: awaits nothing, so both panes' skeletons paint at once. Everything that needs
 * the request is in `NotesLoader`, inside the hole.
 *
 * The gate wraps all of `Hermes.Root`, list pane included, because the `organizationNotes` router
 * doesn't check the module: nothing may prefetch or render notes before the check passes. It's a
 * server check in the hole rather than a client gate around the panes (whose `useOrganization()`
 * would hold the panes back on the org promise for nothing, since the hole has the answer by
 * then). When the module is off, the hole keeps the skeleton and renders `OrganizationModuleGate`
 * to throw `NotEnabledError` in the browser, where `describeError` recognises it. The pages render
 * in parallel with this layout, so each one checks the module again and returns `null`.
 */
export default function Notes_Layout(props: LayoutProps<"/orgs/[slug]/notes">) {
    return (
        <Suspense fallback={<NotesPanes_Skeleton placeholder={INDEX_PLACEHOLDER} />}>
            <NotesLoader params={props.params}>{props.children}</NotesLoader>
        </Suspense>
    );
}

async function NotesLoader({
    params,
    children,
}: {
    params: LayoutProps<"/orgs/[slug]/notes">["params"];
    children: ReactNode;
}) {
    const { slug } = await params;

    if (!(await isOrganizationModuleUsable(slug, "notes"))) {
        return (
            <>
                <NotesPanes_Skeleton placeholder={INDEX_PLACEHOLDER} />
                {/* Rendered only for its request-time part, which the org layout's `generateMetadata` needs. */}
                <div hidden>{children}</div>
                <OrganizationModuleGate
                    moduleId="notes"
                    message="The Notes module is not enabled for this organisation."
                />
            </>
        );
    }

    // Cached per request: `isOrganizationModuleUsable` has already loaded it.
    const { organization } = await requireOrganization(slug);

    const listNotes = trpc.organizationNotes.listNotes.queryOptions({
        organizationId: organization.id,
    });
    prefetch(listNotes);

    // Only `listNotes`: the note pages render in parallel with this layout, so a page's `getNote`
    // may be in flight here, and a missing note's would reject on the client after dehydrating.
    return (
        <HydrateClient queryKeys={[listNotes.queryKey]}>
            <Hermes.Root>
                <Hermes.List>
                    <OrgNotes_List />
                </Hermes.List>
                <Hermes.Detail>{children}</Hermes.Detail>
            </Hermes.Root>
        </HydrateClient>
    );
}
