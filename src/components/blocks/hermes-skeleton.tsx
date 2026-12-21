/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The fallback for a Hermes layout's `<Suspense>` hole: both panes, while the layout checks its
 * gate and starts the list's prefetch (frame plus loader, #593). It's static, so it paints with the
 * frame.
 */

import { ReactNode } from "react";

import { Hermes, hermesDetailPaneClassName, hermesListPaneClassName } from "./hermes";

/**
 * The two panes of `Hermes.Root`, holding `list` and `detail` skeletons. The boxes are the real
 * panes' (`hermesListPaneClassName`, `hermesDetailPaneClassName`), inside a real `Hermes.Root`,
 * so they sit where the panes will and follow the same rule below `md`: only the list on the
 * index route, only the detail on a record.
 *
 * The detail pane has no crossfade (`Hermes.Detail`'s `ViewTransition` has a fixed name, which
 * must be unique on screen). For a detail skeleton that differs between the index and a record,
 * style its parts on the root's `group-data-[selected=…]/hermes` variants.
 */
export function HermesSkeleton({ list, detail }: { list: ReactNode; detail: ReactNode }) {
    return (
        <Hermes.Root aria-busy="true">
            <div data-slot="list" className={hermesListPaneClassName}>
                {list}
            </div>
            <div data-slot="detail" className={hermesDetailPaneClassName}>
                {detail}
            </div>
        </Hermes.Root>
    );
}
