/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import type { Route } from "next";
import { NuqsTestingAdapter, type UrlUpdateEvent } from "nuqs/adapters/testing";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { Switch } from "@/components/ui/switch";

import { Ranger } from "./ranger";

// Next's App Router brings its own React, which has ViewTransition. The installed one doesn't.
vi.mock("react", async (importOriginal) => ({
    ...(await importOriginal<typeof import("react")>()),
    ViewTransition: ({ children }: { children: ReactNode }) => children,
}));

const navigated = vi.fn();
vi.mock("next/link", () => ({
    default: ({
        transitionTypes: _transitionTypes,
        onNavigate,
        ...props
    }: ComponentProps<"a"> & { transitionTypes?: string[]; onNavigate?: () => void }) => (
        <a
            {...props}
            onClick={(ev) => {
                ev.preventDefault();
                onNavigate?.();
                navigated(props.href);
            }}
        />
    ),
}));

type Item = { id: string; name: string; status: string; owner?: string; brand?: string };

const ITEMS: Item[] = [
    { id: "a", name: "Axe", status: "Active", owner: "Ann", brand: "Acme" },
    { id: "b", name: "Bag", status: "Active", owner: "Bob" },
    { id: "c", name: "Cup", status: "Active", owner: "Cat", brand: "Coco" },
    { id: "d", name: "Drill", status: "Archived", owner: "Dan", brand: "Dash" },
];

const TABS: ComponentProps<typeof Ranger.List<Item>>["tabs"] = [
    {
        value: "active",
        label: "Active",
        noun: "active items",
        filter: (item) => item.status === "Active",
    },
    {
        value: "archived",
        label: "Archived",
        noun: "archived items",
        filter: (item) => item.status === "Archived",
    },
];

const queryClient = new QueryClient();

function renderList(
    props: Partial<ComponentProps<typeof Ranger.List<Item>>> = {},
    onUrlUpdate?: (event: UrlUpdateEvent) => void,
) {
    return render(
        <QueryClientProvider client={queryClient}>
            <NuqsTestingAdapter onUrlUpdate={onUrlUpdate} hasMemory>
                <button>Before</button>
                <Ranger.List
                    id="items"
                    noun="items"
                    records={ITEMS}
                    columns={[
                        {
                            id: "name",
                            header: "Name",
                            cell: (item) => item.name,
                            search: (item) => item.name,
                        },
                        {
                            id: "owner",
                            header: "Owner",
                            cell: (item) => item.owner,
                            optional: "hidden",
                        },
                    ]}
                    {...props}
                />
            </NuqsTestingAdapter>
        </QueryClientProvider>,
    );
}

/** Opens one record per row. */
const rowLink = (item: Item) => ({
    href: `/items/${item.id}` as Route,
    queryKey: ["item", item.id],
});

/** Links in two columns, and no brand on the second row. */
const linkColumns: ComponentProps<typeof Ranger.List<Item>>["columns"] = [
    { id: "name", header: "Name", cell: (item) => <a href={`#${item.id}`}>{item.name}</a> },
    { id: "owner", header: "Owner", cell: (item) => <a href={`#${item.owner}`}>{item.owner}</a> },
    {
        id: "brand",
        header: "Brand",
        cell: (item) => item.brand && <a href={`#${item.brand}`}>{item.brand}</a>,
    },
];

const searchBox = () => screen.getByRole("textbox", { name: "Search items" });
const focused = () => document.activeElement?.textContent;
const press = (key: string, init = {}) =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key, ...init });
const names = () =>
    within(screen.getByRole("grid"))
        .getAllByRole("link")
        .map((link) => link.textContent);

beforeEach(() => {
    // jsdom has no layout, so it lacks this.
    Element.prototype.checkVisibility = () => true;
});

afterEach(() => {
    cleanup();
    queryClient.clear();
    window.localStorage.clear();
    navigated.mockClear();
});

describe("Ranger.List search and tabs", () => {
    it("filters by the searchable columns", () => {
        renderList({ rowLink });
        fireEvent.change(searchBox(), { target: { value: " BA " } });
        expect(names()).toEqual(["Bag"]);

        // Owner isn't searchable.
        fireEvent.change(searchBox(), { target: { value: "Ann" } });
        expect(screen.getByText(/No items match/)).toBeTruthy();
    });

    it("shows one tab's records, with counts, and keeps the tab in the URL", async () => {
        const onUrlUpdate = vi.fn();
        renderList({ rowLink, tabs: TABS }, onUrlUpdate);
        expect(names()).toEqual(["Axe", "Bag", "Cup"]);
        expect(screen.getByRole("tab", { name: /Active/ }).textContent).toContain("3");

        fireEvent.mouseDown(screen.getByRole("tab", { name: /Archived/ }), { button: 0 });
        expect(await screen.findByText("Drill")).toBeTruthy();
        await vi.waitFor(() =>
            expect(onUrlUpdate.mock.lastCall?.[0].queryString).toBe("?tab=archived"),
        );
    });

    it("offers the matches on another tab", async () => {
        renderList({ rowLink, tabs: TABS });
        fireEvent.change(searchBox(), { target: { value: "drill" } });
        expect(screen.getByText(/No active items match/)).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Show 1 in Archived" }));
        expect(await screen.findByText("Drill")).toBeTruthy();
    });

    it("searches each tab's own columns", () => {
        renderList({
            rowLink,
            tabs: TABS,
            columns: [
                { id: "name", header: "Name", cell: (item) => item.name, search: (i) => i.name },
                {
                    id: "owner",
                    header: "Owner",
                    cell: (item) => item.owner,
                    search: (item) => item.owner,
                    tabs: ["archived"],
                },
            ],
        });
        // Dan owns the Drill, and Owner is only on the Archived tab.
        fireEvent.change(searchBox(), { target: { value: "dan" } });
        expect(screen.getByText(/No active items match/)).toBeTruthy();
        expect(screen.getByText("Search looks at Name.")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Show 1 in Archived" })).toBeTruthy();
    });

    it("opens on the default tab, with the columns and empty message of each tab", async () => {
        const onUrlUpdate = vi.fn();
        renderList(
            {
                records: ITEMS.filter((item) => item.status === "Archived"),
                rowLink,
                defaultTab: "archived",
                tabs: TABS!.map((tab) => ({ ...tab, emptyMessage: `Nothing ${tab.value}.` })),
                columns: [
                    { id: "name", header: "Name", cell: (item) => item.name },
                    {
                        id: "owner",
                        header: "Owner",
                        cell: (item) => item.owner,
                        tabs: ["archived"],
                    },
                ],
            },
            onUrlUpdate,
        );
        expect(names()).toEqual(["Drill"]);
        expect(screen.getByRole("columnheader", { name: "Owner" })).toBeTruthy();

        fireEvent.mouseDown(screen.getByRole("tab", { name: /Active/ }), { button: 0 });
        expect(await screen.findByText("Nothing active.")).toBeTruthy();
        expect(screen.queryByRole("columnheader", { name: "Owner" })).toBeNull();
        await vi.waitFor(() =>
            expect(onUrlUpdate.mock.lastCall?.[0].queryString).toBe("?tab=active"),
        );
    });

    it("says when there are no records", () => {
        renderList({ records: [], emptyMessage: "Nothing issued." });
        expect(screen.getByText("Nothing issued.")).toBeTruthy();
    });
});

describe("Ranger.List rows", () => {
    it("opens the row's record from anywhere on the row, and caches it for the page", () => {
        renderList({ rowLink });
        fireEvent.click(screen.getByText("Bag").closest("tr")!.cells[1]!);
        expect(navigated).toHaveBeenCalledExactlyOnceWith("/items/b");
        expect(queryClient.getQueryData(["item", "b"])).toEqual(ITEMS[1]);
    });

    it("shows a row with no page as plain text, with the same cells", () => {
        renderList({ rowLink: (item) => (item.id === "b" ? null : rowLink(item)) });
        expect(names()).toEqual(["Axe", "Cup", "Drill"]);

        const row = screen.getByText("Bag").closest("tr")!;
        expect(row.cells).toHaveLength(screen.getByText("Axe").closest("tr")!.cells.length);
        fireEvent.click(row.cells[0]!);
        expect(navigated).not.toHaveBeenCalled();
    });

    it("leaves another control in the row to do its own thing", () => {
        renderList({
            rowLink,
            columns: [
                { id: "name", header: "Name", cell: (item) => item.name },
                { id: "menu", header: "Menu", cell: (item) => <button>Edit {item.name}</button> },
            ],
        });
        fireEvent.click(screen.getByRole("button", { name: "Edit Bag" }));
        expect(navigated).not.toHaveBeenCalled();
    });

    it("ends a row with its action in place of the chevron", () => {
        renderList({
            rowLink: (item) => (item.id === "b" ? null : rowLink(item)),
            rowAction: (item) => item.id === "b" && <button>Menu for {item.name}</button>,
        });
        const bag = screen.getByText("Bag").closest("tr")!;
        expect(within(bag.cells[bag.cells.length - 1]!).getByRole("button").textContent).toBe(
            "Menu for Bag",
        );
        const axe = screen.getByText("Axe").closest("tr")!;
        expect(axe.cells).toHaveLength(bag.cells.length);
        expect(within(axe).queryByRole("button")).toBeNull();
    });

    it("moves past a menu's button on ↓, though the button opens on it", () => {
        renderList({
            rowLink,
            rowAction: (item) => (
                // As Radix's menu trigger does.
                <button onKeyDown={(ev) => ev.key === "ArrowDown" && ev.preventDefault()}>
                    Menu for {item.name}
                </button>
            ),
        });
        screen.getByRole("button", { name: "Menu for Axe" }).focus();
        press("ArrowDown");
        expect(focused()).toBe("Menu for Bag");
    });

    it("opens a new tab on cmd-click and middle-click", () => {
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        renderList({ rowLink });
        const cell = screen.getByText("Bag").closest("tr")!.cells[1]!;
        fireEvent.click(cell, { metaKey: true });
        fireEvent(cell, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
        expect(open).toHaveBeenCalledTimes(2);
        expect(navigated).not.toHaveBeenCalled();
        open.mockRestore();
    });

    it("remembers the columns chosen in this browser", () => {
        window.localStorage.setItem("ranger-columns:items", JSON.stringify({ owner: true }));
        renderList({ rowLink });
        expect(screen.getByRole("columnheader", { name: "Owner" })).toBeTruthy();
    });

    it("ignores a stored column choice it can't read", () => {
        window.localStorage.setItem("ranger-columns:items", "{nope");
        renderList({ rowLink });
        expect(screen.queryByRole("columnheader", { name: "Owner" })).toBeNull();
    });
});

describe("Ranger.List keyboard", () => {
    it("moves between the search box and the rows", () => {
        renderList({ rowLink });
        searchBox().focus();
        press("ArrowDown");
        expect(focused()).toBe("Axe");
        press("ArrowDown");
        expect(focused()).toBe("Bag");
        press("Escape");
        expect(document.activeElement).toBe(searchBox());
        press("ArrowDown");
        press("ArrowUp");
        expect(document.activeElement).toBe(searchBox());
    });

    it("moves between a row's links, keeping to the column past a row with no link there", () => {
        renderList({ columns: linkColumns });
        screen.getByText("Axe").focus();
        press("ArrowRight");
        press("ArrowRight");
        expect(focused()).toBe("Acme");
        press("ArrowRight");
        expect(focused()).toBe("Acme");
        press("ArrowDown");
        expect(focused()).toBe("Bob");
        press("ArrowDown");
        expect(focused()).toBe("Coco");
        press("ArrowLeft");
        expect(focused()).toBe("Cat");
    });

    it("leaves the browser's own shortcuts alone", () => {
        renderList({ columns: linkColumns });
        screen.getByText("Ann").focus();
        press("ArrowLeft", { metaKey: true });
        press("ArrowLeft", { altKey: true });
        expect(focused()).toBe("Ann");
    });

    it("moves between switches, past a row without one", () => {
        renderList({
            columns: [
                { id: "name", header: "Name", cell: (item) => item.name },
                {
                    id: "on",
                    header: "On",
                    pinned: true,
                    cell: (item) =>
                        item.id === "b" ? "Locked" : <Switch aria-label={item.name} />,
                },
            ],
        });
        const axe = screen.getByRole("switch", { name: "Axe" });
        axe.focus();
        fireEvent.click(axe);
        expect(axe.getAttribute("aria-checked")).toBe("true");
        press("ArrowDown");
        expect(document.activeElement).toBe(screen.getByRole("switch", { name: "Cup" }));
    });

    it("is one tab stop, back at the first link after focus leaves", () => {
        renderList({ columns: linkColumns });
        const tabStops = () =>
            within(screen.getByRole("grid"))
                .getAllByRole("link")
                .filter((link) => link.tabIndex === 0)
                .map((link) => link.textContent);
        expect(tabStops()).toEqual(["Axe"]);
        screen.getByText("Cat").focus();
        expect(tabStops()).toEqual(["Cat"]);
        screen.getByText("Before").focus();
        expect(tabStops()).toEqual(["Axe"]);
    });

    it("can be entered when the first row has no links", () => {
        renderList({
            columns: [
                {
                    id: "brand",
                    header: "Brand",
                    cell: (item) =>
                        item.id === "a" ? item.name : <a href={`#${item.id}`}>{item.name}</a>,
                    search: (item) => item.name,
                },
            ],
        });
        expect(screen.getByText("Bag").tabIndex).toBe(0);
        searchBox().focus();
        press("ArrowDown");
        expect(focused()).toBe("Bag");
    });

    it("shows more rows on request, moving to the first new one", () => {
        renderList({ rowLink, pageSize: 2 });
        expect(names()).toEqual(["Axe", "Bag"]);
        fireEvent.click(screen.getByRole("button", { name: "Show more" }));
        expect(names()).toEqual(["Axe", "Bag", "Cup", "Drill"]);
        expect(focused()).toBe("Cup");
        expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();

        // Search looks past the first page.
        cleanup();
        renderList({ rowLink, pageSize: 2 });
        fireEvent.change(searchBox(), { target: { value: "drill" } });
        expect(names()).toEqual(["Drill"]);
    });

    it("shows enough rows to focus the link last followed", () => {
        const { unmount } = renderList({ rowLink, pageSize: 2 });
        fireEvent.click(screen.getByRole("button", { name: "Show more" }));
        fireEvent.click(screen.getByText("Cup"));
        unmount();
        renderList({ rowLink, pageSize: 2 });
        expect(focused()).toBe("Cup");
    });

    it("doesn't count a right-click as following a link", () => {
        const { unmount } = renderList({ rowLink });
        fireEvent(
            screen.getByText("Cup"),
            new MouseEvent("auxclick", { bubbles: true, button: 2 }),
        );
        unmount();
        renderList({ rowLink });
        expect(focused()).not.toBe("Cup");
    });

    it("focuses the link last followed when the list is opened again", () => {
        const { unmount } = renderList({ rowLink });
        fireEvent.click(screen.getByText("Cup"));
        unmount();
        renderList({ rowLink });
        expect(focused()).toBe("Cup");
    });
});
