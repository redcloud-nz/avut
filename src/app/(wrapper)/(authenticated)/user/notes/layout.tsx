/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /user/notes
 */

import { notFound } from "next/navigation";
import { ReactNode, Suspense } from "react";

import { Hermes } from "@/components/blocks/hermes";
import { NotesPanes_Skeleton } from "@/components/notes/notes-skeleton";
import { UserNotes_List } from "@/modules/user-notes/components/user-notes-list";
import { resolveUserModuleFlags } from "@/server/module-flags";
import { requireSession } from "@/server/session";
import { HydrateClient, prefetch, trpc } from "@/trpc/server";

/** The index page's placeholder, which the skeleton's detail pane shows on the index route. */
const INDEX_PLACEHOLDER = "Select a note, or create a new one.";

/**
 * The personal notes frame: awaits nothing, so both panes' skeletons paint at once. Everything
 * that needs the request is in `UserNotesLoader`, inside the hole.
 *
 * The check wraps all of `Hermes.Root`, list pane included, because the `userNotes` router doesn't
 * check the flag: nothing may prefetch or render notes before the check passes. When personal
 * notes are off, the hole calls `notFound()`, which the user scope's `not-found.tsx` shows. The
 * pages render in parallel with this layout, so each one checks again and returns `null`.
 */
export default function UserNotes_Layout(props: LayoutProps<"/user/notes">) {
    return (
        <Suspense fallback={<NotesPanes_Skeleton placeholder={INDEX_PLACEHOLDER} />}>
            <UserNotesLoader>{props.children}</UserNotesLoader>
        </Suspense>
    );
}

async function UserNotesLoader({ children }: { children: ReactNode }) {
    // Personal notes share the `notes-module` flag with org notes. Both calls are cached per
    // request, shared with the authenticated layout's session gate and the user layout's sidebar
    // menu. Sequential: flag evaluation uses `Math.random()`, which prerendering rejects until the
    // session read has made the render dynamic.
    await requireSession();
    const userModuleFlags = await resolveUserModuleFlags();
    if (!userModuleFlags["user-notes"]) notFound();

    const listNotes = trpc.userNotes.listNotes.queryOptions();
    prefetch(listNotes);

    // Only `listNotes`: the note pages render in parallel with this layout, so a page's `getNote`
    // may be in flight here, and a missing note's would reject on the client after dehydrating.
    return (
        <HydrateClient queryKeys={[listNotes.queryKey]}>
            <Hermes.Root>
                <Hermes.List>
                    <UserNotes_List />
                </Hermes.List>
                <Hermes.Detail>{children}</Hermes.Detail>
            </Hermes.Root>
        </HydrateClient>
    );
}
