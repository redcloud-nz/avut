/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useDebouncer } from "@tanstack/react-pacer";
import type { MutationStatus } from "@tanstack/react-query";

/**
 * The debounced-save core shared by the draft forms (the I3 forms and the I3 audit).
 *
 * Pass the save function (normally a mutation's `mutate`, closed over what the save needs) and
 * the mutation's `status` and `reset`. `handleChange(data)` resets a settled mutation, so the
 * save indicator goes back to idle, and queues a save of `data` after `wait` ms without another
 * change. Call `cancel()` before submitting, to drop a pending (not yet sent) save. A save
 * already in flight can still land; the caller's submit has to cope with that. `flush()` sends a
 * pending save now, e.g. when the page is being hidden or closed.
 *
 * A save still pending when the component unmounts is dropped, unless `flushOnUnmount` is set: then
 * it's sent. With `cacheComponents`, that includes Next hiding the page on an in-app navigation.
 */
export function useDebouncedAutosave<TData>({
    save,
    status,
    reset,
    wait = 2000,
    flushOnUnmount = false,
}: {
    save: (data: TData) => void;
    status: MutationStatus;
    reset: () => void;
    wait?: number;
    flushOnUnmount?: boolean;
}) {
    const debouncer = useDebouncer(save, {
        wait,
        onUnmount: (debouncer) => (flushOnUnmount ? debouncer.flush() : debouncer.cancel()),
    });

    function handleChange(data: TData) {
        // Reset the mutation state
        if (status === "success") {
            reset();
        }

        // Trigger the debounced mutation to save the data
        debouncer.maybeExecute(data);
    }

    function cancel() {
        debouncer.cancel();
    }

    function flush() {
        debouncer.flush();
    }

    return { handleChange, cancel, flush };
}
