/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import {
    ChevronRightIcon,
    EllipsisVerticalIcon,
    SearchIcon,
    SearchXIcon,
    XIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useQueryState } from "nuqs";
import {
    CSSProperties,
    KeyboardEvent,
    ReactNode,
    RefObject,
    useDeferredValue,
    useRef,
    useState,
    ViewTransition,
} from "react";
import { flushSync } from "react-dom";

import { useHotkey } from "@tanstack/react-hotkeys";
import { QueryKey, useQueryClient } from "@tanstack/react-query";

import { DRILL_DOWN, SharedName } from "@/components/drilldown-transition";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty";
import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupInput,
} from "@/components/ui/input-group";
import {
    Table,
    TableBody,
    TableCell,
    TableHeadCell,
    TableHeader,
    TablePanel,
    TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SEARCH_HOTKEY } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";

import { useRangerColumnChoices } from "./ranger-columns";
import { useSearchHighlight } from "./ranger-highlight";
import { isLastFollowed, useRangerNavigation } from "./ranger-navigation";

export type RangerColumn<TRecord> = {
    id: string;
    header: string;
    cell: (record: TRecord) => ReactNode;
    /** The text the search box looks at. Leave out to keep the column out of the search. */
    search?: (record: TRecord) => string | null | undefined;
    /** Lists the column in the ⋮ menu, shown or hidden to begin with. */
    optional?: "shown" | "hidden";
    /** On a narrow page, show this column under the first one. The other columns are hidden there. */
    stacked?: boolean;
    /** On a narrow page, keep this column at the end of the row. For a control, like a switch. */
    pinned?: boolean;
    /** Share of the table's width relative to the other columns. Default 1. */
    width?: number;
    /** The tabs (their `value`s) that have this column. Default all of them. */
    tabs?: string[];
};

type RangerTab<TRecord> = {
    /** The value in the URL (`?tab=`). The default tab leaves the URL clean. */
    value: string;
    label: string;
    /** What the tab lists, as it reads in "No … match" (e.g. "archived teams"). */
    noun: string;
    filter: (record: TRecord) => boolean;
    /** Shown when the tab is empty without a search. Default "No <noun>". */
    emptyMessage?: string;
};

type RangerRowLink = {
    href: Route;
    /** The `SharedName` the record's page gives its title, so the name glides between the two. */
    sharedName?: string;
    /**
     * The query the record's page reads, when it returns the same data as the list's record. The
     * record is put in the cache under it, so the page renders at once.
     */
    queryKey?: QueryKey;
    /** Badges beside the name, outside the link (e.g. "Withdrawn"). */
    badges?: ReactNode;
};

type RangerListProps<TRecord> = {
    /** Identifies the list, for remembering its columns and the last link followed. */
    id: string;
    /** What the list holds, plural and lower case (e.g. "teams"). */
    noun: string;
    /** In the order to show them. */
    records: TRecord[];
    /** When the records were loaded (the query's `dataUpdatedAt`), for `rowLink`'s `queryKey`. */
    recordsUpdatedAt?: number;
    columns: RangerColumn<TRecord>[];
    /**
     * The record a row opens, or `null` for a row with no page. The whole row is clickable, and its
     * first cell holds the link. Leave it out when no row has one main record: cells can hold their
     * own links either way.
     */
    rowLink?: (record: TRecord) => RangerRowLink | null;
    /** A control for the end of a row (a ⋮ menu or an icon button), in place of its chevron. */
    rowAction?: (record: TRecord) => ReactNode;
    /** How many icon buttons `rowAction` holds, to size the row-end cell. Default 1. */
    rowActionIcons?: 1 | 2;
    tabs?: RangerTab<TRecord>[];
    /** The `value` of the tab to open on. Default the first. */
    defaultTab?: string;
    /** Shown when the list is empty without a search. Default "No <noun>". */
    emptyMessage?: string;
    /** Controls beside the search box that narrow `records` (e.g. a select). The list does the filtering. */
    filters?: ReactNode;
    /** For a list that keeps growing: how many rows to start with, and to add with each "Show more". */
    pageSize?: number;
};

/**
 * A short list of records for finding one and opening it: search, optional tabs, every row on one
 * page in a fixed order. For a table that needs sorting, column filters or paging use `Kaga`.
 * Converting a list, and what its records' pages need, is in `docs/patterns/ranger-list.md`.
 *
 * Arrow keys move between links in both directions (see `useRangerNavigation`). When the page is
 * narrow (a container query at 36rem, as the sidebar takes width from the page), each row collapses
 * to its first column over the `stacked` ones, with any `pinned` ones at the end.
 */
function RangerList<TRecord extends { id: string | number }>({
    id,
    noun,
    records,
    recordsUpdatedAt,
    columns: allColumns,
    rowLink,
    rowAction,
    rowActionIcons = 1,
    tabs = [],
    defaultTab = tabs[0]?.value,
    emptyMessage,
    filters,
    pageSize = Infinity,
}: RangerListProps<TRecord>) {
    const [tabParam, setTabParam] = useQueryState("tab");
    const findTab = (tabValue: string | null) => tabs.find(({ value }) => value === tabValue);
    const tab = findTab(tabParam) ?? findTab(defaultTab ?? null) ?? tabs[0];
    // The list and the underline follow the tab a moment later, as a deferred update: that's what
    // makes React animate them (a plain state change doesn't trigger a ViewTransition).
    const shownTabValue = useDeferredValue(tab?.value);
    const shownTab = tabs.find(({ value }) => value === shownTabValue) ?? tab;
    const onFirstTab = shownTab === tabs[0];

    // Which way the lists slide. Set as the tab changes, before the list follows it, so the list
    // that's leaving knows too.
    const tabIndex = tab ? tabs.indexOf(tab) : 0;
    const [slide, setSlide] = useState({ tabIndex, forward: true });
    if (slide.tabIndex !== tabIndex) {
        setSlide({ tabIndex, forward: tabIndex > slide.tabIndex });
    }

    const [search, setSearch] = useState("");
    const needle = search.trim().toLowerCase();
    const searchRef = useRef<HTMLInputElement>(null);
    const columnsIn = (inTab: RangerTab<TRecord> | undefined) =>
        allColumns.filter((column) => !column.tabs || !inTab || column.tabs.includes(inTab.value));
    const columns = columnsIn(shownTab);
    const searchColumns = columns.filter((column) => column.search);

    const [columnChoices, setColumnChoice] = useRangerColumnChoices(id);
    const isShown = (column: RangerColumn<TRecord>) =>
        !column.optional || (columnChoices[column.id] ?? column.optional === "shown");
    const shownColumns = columns.filter(isShown);
    /** The width of the cell rows end with, for the chevron or `rowAction`; `null` for none. */
    const rowEnd = rowLink || rowAction ? ROW_END_WIDTHS[rowAction ? rowActionIcons : 1] : null;
    const hasRowEnd = rowEnd !== null;

    function matchesIn(inTab: RangerTab<TRecord> | undefined) {
        const tabRecords = inTab ? records.filter(inTab.filter) : records;
        if (!needle) return tabRecords;
        const tabColumns = columnsIn(inTab);
        return tabRecords.filter((record) =>
            tabColumns.some((column) => column.search?.(record)?.toLowerCase().includes(needle)),
        );
    }
    const rows = matchesIn(shownTab);

    // "Show more" applies to one tab and search: changing either starts again from the first page.
    const view = `${shownTab?.value ?? ""}:${needle}`;
    const [more, setMore] = useState(() => {
        // Coming back from a record further down, show enough rows to include it.
        const index = rows.findIndex((row) => {
            const link = rowLink?.(row);
            return link && isLastFollowed(id, link.href);
        });
        return { view, pages: Math.floor(Math.max(index, 0) / pageSize) };
    });
    const morePages = more.view === view ? more.pages : 0;
    const rowLimit = pageSize * (1 + morePages);

    function focusSearch() {
        searchRef.current?.focus();
        return searchRef.current !== null;
    }

    const { bodyRef, bodyHandlers, focusRow } = useRangerNavigation(id, focusSearch);
    useSearchHighlight(bodyRef, needle);

    function showMore() {
        // Render the new rows first, to move focus to them: the button may be gone.
        flushSync(() => setMore({ view, pages: morePages + 1 }));
        focusRow(rowLimit);
    }

    function selectTab(value: string) {
        void setTabParam(value === defaultTab ? null : value);
    }

    function clearSearch() {
        setSearch("");
        focusSearch();
    }

    return (
        <div data-component="RangerList" className="@container">
            <div className="flex flex-col gap-2">
                <div
                    className={cn(
                        "grid grid-cols-1 items-center gap-2",
                        // Filters take room from the tabs, so they go beside them later.
                        tabs.length > 0 &&
                            (filters ? "@3xl:grid-cols-[1fr_auto]" : "@xl:grid-cols-[1fr_auto]"),
                    )}
                >
                    {tab && (
                        <Tabs className="min-w-0" value={tab.value} onValueChange={selectTab}>
                            <TabsList variant="line">
                                {tabs.map(({ value, label, filter }) => (
                                    <TabsTrigger key={value} value={value} className="after:hidden">
                                        {label}
                                        <span className="text-muted-foreground tabular-nums">
                                            {records.filter(filter).length}
                                        </span>
                                        {value === shownTab?.value && <TabUnderline listId={id} />}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                        </Tabs>
                    )}
                    <div className="flex min-w-0 items-center gap-2">
                        {filters}
                        <ButtonGroup
                            className={cn(
                                "w-full min-w-0",
                                tabs.length > 0 && (filters ? "@3xl:w-64" : "@xl:w-80"),
                            )}
                        >
                            {searchColumns.length > 0 && (
                                <RangerSearch
                                    ref={searchRef}
                                    noun={noun}
                                    value={search}
                                    onValueChange={setSearch}
                                    onClear={clearSearch}
                                    onEnterList={() => focusRow(0)}
                                />
                            )}
                            <RangerColumnsMenu
                                columns={columns.filter((column) => column.optional)}
                                isShown={isShown}
                                onShownChange={setColumnChoice}
                            />
                        </ButtonGroup>
                    </div>
                </div>

                {/* Going to a later tab, its list comes in from the right and the old one leaves on the left. */}
                <ViewTransition
                    // The same key with no tabs as on the first one, so tabs that arrive after the
                    // list (they can depend on another query) don't remount it.
                    key={onFirstTab ? "" : shownTab?.value}
                    enter={slide.forward ? "tab-right" : "tab-left"}
                    exit={slide.forward ? "tab-left" : "tab-right"}
                    default="none"
                >
                    <TablePanel>
                        {/* Fixed layout, so the columns don't shift as a search changes the rows. */}
                        <Table
                            role="grid"
                            aria-label={noun}
                            // With many columns shown, scroll sideways rather than squeeze them.
                            className="table-fixed @xl:min-w-(--ranger-min-width)"
                            style={
                                {
                                    "--ranger-min-width": `${shownColumns.length * 7.5}rem`,
                                } as CSSProperties
                            }
                        >
                            <RangerHeader columns={shownColumns} rowEnd={rowEnd} />
                            <TableBody
                                ref={bodyRef}
                                {...bodyHandlers}
                                // Narrow, a cell can hold several links, so the focused one is underlined.
                                className="[&_:focus-visible]:ring-0 [&_:focus-visible]:outline-none @max-xl:[&_a:focus-visible:not([data-row-link])]:underline"
                            >
                                {rows.slice(0, rowLimit).map((record) => (
                                    <RangerRow
                                        key={record.id}
                                        record={record}
                                        recordUpdatedAt={recordsUpdatedAt}
                                        columns={columns}
                                        isShown={isShown}
                                        link={rowLink?.(record)}
                                        rowEnd={rowEnd}
                                        action={rowAction?.(record)}
                                    />
                                ))}
                            </TableBody>
                            {rows.length === 0 && (
                                <TableBody>
                                    <TableRow className="hover:bg-transparent">
                                        <TableCell
                                            colSpan={shownColumns.length + (hasRowEnd ? 1 : 0)}
                                            className="whitespace-normal"
                                        >
                                            {needle ? (
                                                <RangerNoMatches
                                                    search={search.trim()}
                                                    noun={shownTab?.noun ?? noun}
                                                    searchedColumns={searchColumns.map(
                                                        (column) => column.header,
                                                    )}
                                                    otherTabs={tabs
                                                        .filter((other) => other !== shownTab)
                                                        .map((other) => ({
                                                            ...other,
                                                            count: matchesIn(other).length,
                                                        }))
                                                        .filter(({ count }) => count > 0)}
                                                    onSelectTab={(value) => {
                                                        selectTab(value);
                                                        focusSearch();
                                                    }}
                                                    onClear={clearSearch}
                                                />
                                            ) : (
                                                <Empty>
                                                    <EmptyDescription>
                                                        {shownTab?.emptyMessage ||
                                                            (records.length === 0 &&
                                                                emptyMessage) ||
                                                            `No ${shownTab?.noun ?? noun}`}
                                                    </EmptyDescription>
                                                </Empty>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                </TableBody>
                            )}
                        </Table>
                    </TablePanel>
                </ViewTransition>
                {rows.length > rowLimit && (
                    <div className="flex justify-center">
                        <Button variant="outline" onClick={showMore}>
                            Show more
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}

/** The row-end cell's width, by how many icon buttons it holds. */
const ROW_END_WIDTHS = { 1: "w-9", 2: "w-18" } as const;

function RangerHeader<TRecord>({
    columns,
    rowEnd,
}: {
    columns: RangerColumn<TRecord>[];
    rowEnd: string | null;
}) {
    const totalWidth = columns.reduce((total, { width = 1 }) => total + width, 0);

    return (
        <TableHeader className="hidden @xl:table-header-group">
            <TableRow className="hover:bg-transparent">
                {columns.map(({ id, header, width = 1 }, index) => (
                    <TableHeadCell
                        key={id}
                        className="truncate"
                        // The last column takes what's left, after the chevron or action.
                        style={
                            index < columns.length - 1
                                ? { width: `${(100 * width) / totalWidth}%` }
                                : undefined
                        }
                    >
                        {header}
                    </TableHeadCell>
                ))}
                {rowEnd && <TableHeadCell className={rowEnd} />}
            </TableRow>
        </TableHeader>
    );
}

function RangerRow<TRecord>({
    record,
    recordUpdatedAt,
    columns,
    isShown,
    link,
    rowEnd,
    action,
}: {
    record: TRecord;
    recordUpdatedAt: number | undefined;
    columns: RangerColumn<TRecord>[];
    isShown: (column: RangerColumn<TRecord>) => boolean;
    /** `null` when this row has no page, `undefined` when the list has no row links. */
    link: RangerRowLink | null | undefined;
    rowEnd: string | null;
    action: ReactNode;
}) {
    const queryClient = useQueryClient();
    const [firstColumn, ...otherColumns] = columns;
    const first = firstColumn?.cell(record);

    // Hand the record to its page, so the page renders at once (and the name can glide into the
    // title) instead of suspending. Dated as the list's, so the server's newer copy replaces it.
    function handleNavigate() {
        if (!link?.queryKey || queryClient.getQueryData(link.queryKey)) return;
        queryClient.setQueryData(link.queryKey, record, { updatedAt: recordUpdatedAt });
    }

    return (
        <TableRow
            className={cn(
                // No transition: the highlight has to keep up with a held ↑/↓.
                "rounded-lg outline-ring -outline-offset-2 transition-none",
                // The row is outlined when its own link has focus, and tinted when another link has.
                "has-[[data-row-link]:focus-visible]:outline-2 has-[:focus-visible:not([data-row-link])]:bg-accent/50",
                link && "cursor-pointer",
            )}
        >
            <TableCell className={cn(CELL_CLASS, "py-2.5 @xl:py-2")}>
                <div className="flex items-center gap-2">
                    <div className="truncate" data-search={firstColumn?.search && ""}>
                        {link ? (
                            <Link
                                data-row-link
                                href={link.href}
                                transitionTypes={DRILL_DOWN}
                                onNavigate={handleNavigate}
                                className="font-medium hover:underline"
                            >
                                {link.sharedName ? (
                                    <SharedName name={link.sharedName}>{first}</SharedName>
                                ) : (
                                    first
                                )}
                            </Link>
                        ) : (
                            first
                        )}
                    </div>
                    {link?.badges}
                </div>
                {otherColumns
                    .filter((column) => column.stacked)
                    .map((column) => (
                        <div
                            key={column.id}
                            data-search={column.search && ""}
                            className="truncate text-muted-foreground empty:hidden @xl:hidden"
                        >
                            {column.cell(record)}
                        </div>
                    ))}
            </TableCell>
            {otherColumns.filter(isShown).map((column) => (
                <TableCell
                    key={column.id}
                    data-search={column.search && ""}
                    className={cn(
                        CELL_CLASS,
                        "truncate",
                        column.pinned
                            ? "w-32 pr-4 text-right @xl:text-left"
                            : "hidden @xl:table-cell",
                        link !== undefined && "text-muted-foreground",
                    )}
                >
                    {column.cell(record)}
                </TableCell>
            ))}
            {rowEnd && (
                <TableCell
                    className={cn(
                        CELL_CLASS,
                        rowEnd,
                        "text-muted-foreground",
                        action ? "p-0" : "pr-3",
                    )}
                >
                    {action || (link && <ChevronRightIcon aria-hidden className="size-4" />)}
                </TableCell>
            )}
        </TableRow>
    );
}

/** Outlines the cell when one of its own links has focus (the row link outlines the row instead). */
const CELL_CLASS =
    "outline-ring -outline-offset-2 has-[:focus-visible:not([data-row-link])]:rounded-lg has-[:focus-visible:not([data-row-link])]:outline-2";

function RangerSearch({
    ref,
    noun,
    value,
    onValueChange,
    onClear,
    onEnterList,
}: {
    ref: RefObject<HTMLInputElement | null>;
    noun: string;
    value: string;
    onValueChange: (value: string) => void;
    onClear: () => void;
    /** ↓ pressed. Returns whether there was a row to go to. */
    onEnterList: () => boolean;
}) {
    // The same key and help entry as Kaga's search.
    useHotkey(SEARCH_HOTKEY, () => ref.current?.focus(), {
        preventDefault: true,
        meta: { name: "Focus search", category: "Table" },
    });

    function handleKeyDown(ev: KeyboardEvent<HTMLInputElement>) {
        if (ev.key === "ArrowDown") {
            if (onEnterList()) ev.preventDefault();
        } else if (ev.key === "Escape") {
            ev.currentTarget.blur();
        }
    }

    return (
        <InputGroup className="grow bg-background @max-xl:rounded-r-lg!">
            <InputGroupInput
                ref={ref}
                name="search"
                aria-label={`Search ${noun}`}
                placeholder="Search..."
                value={value}
                onChange={(ev) => onValueChange(ev.target.value)}
                onKeyDown={handleKeyDown}
            />
            <InputGroupAddon>
                <SearchIcon className="size-4" />
            </InputGroupAddon>
            {value !== "" && (
                <InputGroupAddon align="inline-end">
                    <InputGroupButton
                        type="button"
                        size="icon-xs"
                        aria-label="Clear search"
                        title="Clear"
                        onClick={onClear}
                    >
                        <XIcon />
                    </InputGroupButton>
                </InputGroupAddon>
            )}
        </InputGroup>
    );
}

function RangerColumnsMenu<TRecord>({
    columns,
    isShown,
    onShownChange,
}: {
    columns: RangerColumn<TRecord>[];
    isShown: (column: RangerColumn<TRecord>) => boolean;
    onShownChange: (columnId: string, shown: boolean) => void;
}) {
    if (columns.length === 0) return null;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="outline"
                    size="icon"
                    aria-label="Table options"
                    className="hidden @xl:inline-flex"
                >
                    <EllipsisVerticalIcon className="size-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                    {columns.map((column) => (
                        <DropdownMenuCheckboxItem
                            key={column.id}
                            checked={isShown(column)}
                            onSelect={(ev) => ev.preventDefault()}
                            onCheckedChange={(checked) => onShownChange(column.id, checked)}
                        >
                            {column.header}
                        </DropdownMenuCheckboxItem>
                    ))}
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

const listFormat = new Intl.ListFormat("en-NZ", { type: "conjunction" });

function RangerNoMatches({
    search,
    noun,
    searchedColumns,
    otherTabs,
    onSelectTab,
    onClear,
}: {
    search: string;
    noun: string;
    searchedColumns: string[];
    /** The other tabs that do have matches. */
    otherTabs: { value: string; label: string; count: number }[];
    onSelectTab: (value: string) => void;
    onClear: () => void;
}) {
    return (
        <Empty role="status">
            <EmptyHeader>
                <EmptyMedia variant="icon">
                    <SearchXIcon />
                </EmptyMedia>
                <EmptyTitle className="wrap-anywhere">
                    No {noun} match &ldquo;{search}&rdquo;
                </EmptyTitle>
                <EmptyDescription>
                    Search looks at {listFormat.format(searchedColumns)}.
                </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center">
                {otherTabs.map((tab) => (
                    <Button key={tab.value} size="sm" onClick={() => onSelectTab(tab.value)}>
                        Show {tab.count} in {tab.label}
                    </Button>
                ))}
                <Button size="sm" variant="outline" onClick={onClear}>
                    Clear search
                </Button>
            </EmptyContent>
        </Empty>
    );
}

/** The selected tab's underline. Only one is rendered at a time, so it glides from tab to tab. */
function TabUnderline({ listId }: { listId: string }) {
    return (
        <ViewTransition name={`${listId}-tab-underline`} share="tab-underline" default="none">
            <span aria-hidden className="absolute inset-x-0 bottom-[-5px] h-0.5 bg-foreground" />
        </ViewTransition>
    );
}

export const Ranger = {
    List: RangerList,
} as const;
