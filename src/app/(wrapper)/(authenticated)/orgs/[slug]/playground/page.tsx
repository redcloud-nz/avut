/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /orgs/[slug]/playground
 */

import type { Route } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { IndexListSkeleton } from "@/components/blocks/saratoga-skeleton";
import { Std } from "@/components/blocks/std";

import { requirePlayground } from "./_components/require-playground";
import { playgroundRegistry } from "./_registry";

type Props = PageProps<"/orgs/[slug]/playground">;

export const instant = true;

export default function Playground_Index_Page(props: Props) {
    return (
        <Std.Page>
            <div className="mx-auto w-full max-w-3xl space-y-4">
                <header className="space-y-0.5">
                    <h1 className="text-xl font-semibold">UI component playground</h1>
                    <p className="text-sm text-muted-foreground">
                        Live sandboxes for exercising components against the real app runtime —
                        session, current org, tRPC, query client. Nothing here is persisted.
                    </p>
                </header>

                <Suspense fallback={<IndexListSkeleton items={playgroundRegistry.length} />}>
                    <PlaygroundIndexLoader params={props.params} />
                </Suspense>
            </div>
        </Std.Page>
    );
}

/** The flag gate, then the sandbox links, which need the slug. */
async function PlaygroundIndexLoader({ params }: Pick<Props, "params">) {
    await requirePlayground();
    const { slug } = await params;

    return (
        <ul className="space-y-2">
            {playgroundRegistry.map((entry) => (
                <li key={entry.slug}>
                    <Link
                        href={`/orgs/${slug}/playground/${entry.slug}` as Route}
                        className="block rounded-lg border p-3 transition-colors hover:bg-accent"
                    >
                        <div className="font-medium">{entry.title}</div>
                        <div className="text-sm text-muted-foreground">{entry.description}</div>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
