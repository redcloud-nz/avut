/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { Activity, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { fireEvent, render, screen } from "@testing-library/react";

import { useDebouncedAutosave } from "./use-debounced-autosave";
import { useVisitKey } from "./use-visit-key";

/** Stands in for the query cache: what the form saves to, and starts from. */
const cache = { value: "" };

function Form({ initial, flushOnUnmount }: { initial: string; flushOnUnmount: boolean }) {
    const [value, setValue] = useState(initial);
    const { handleChange } = useDebouncedAutosave<string>({
        save: (data) => {
            cache.value = data;
        },
        status: "idle",
        reset: vi.fn(),
        flushOnUnmount,
    });
    return (
        <input
            value={value}
            onChange={(event) => {
                setValue(event.target.value);
                handleChange(event.target.value);
            }}
        />
    );
}

function Page({ flushOnUnmount }: { flushOnUnmount: boolean }) {
    const visit = useVisitKey();
    return <Form key={visit} initial={cache.value} flushOnUnmount={flushOnUnmount} />;
}

const page = (mode: "visible" | "hidden", flushOnUnmount = true) => (
    <Activity mode={mode}>
        <Page flushOnUnmount={flushOnUnmount} />
    </Activity>
);

const input = () => screen.getByRole<HTMLInputElement>("textbox", { hidden: true });

describe("an autosaved form on a page Next keeps mounted", () => {
    it("sends a pending save as the page is hidden, and starts from it on return", () => {
        cache.value = "";
        const { rerender } = render(page("visible"));
        fireEvent.change(input(), { target: { value: "mine" } });
        expect(cache.value).toBe("");

        rerender(page("hidden"));
        expect(cache.value).toBe("mine");

        rerender(page("visible"));
        expect(input().value).toBe("mine");
    });

    it("starts from what was cached while the page was hidden", () => {
        cache.value = "mine";
        const { rerender } = render(page("visible"));
        rerender(page("hidden"));
        cache.value = "theirs";
        rerender(page("visible"));
        expect(input().value).toBe("theirs");
    });

    it("drops a pending save without flushOnUnmount", () => {
        cache.value = "";
        const { rerender } = render(page("visible", false));
        fireEvent.change(input(), { target: { value: "mine" } });
        rerender(page("hidden", false));
        expect(cache.value).toBe("");
    });
});
