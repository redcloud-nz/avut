/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The home page's Skill Track pictures, built from Skill Track's real components (the recording
 * row, the status badge) and the app's own shell pieces, with made-up people and results held in
 * local state. The recording rows work: tap Pass or Fail. Like a docs demo, nothing is saved.
 * The page chrome around them (navbar, list pane, report table) copies the app's classes, so the
 * pictures follow the pages as their look changes.
 */

"use client";

import {
    BellIcon,
    ChevronDownIcon,
    ChevronRightIcon,
    CircleHelpIcon,
    CircleUserRoundIcon,
    ListChecksIcon,
    MoonIcon,
    PanelLeftIcon,
    PencilIcon,
    SlidersHorizontalIcon,
    SunIcon,
    UserIcon,
    XIcon,
} from "lucide-react";
import Image from "next/image";
import { useState, type CSSProperties, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DataItem, DataItemTitle, DataItemValue, DataList } from "@/components/ui/data-item";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
    Item,
    ItemActions,
    ItemContent,
    ItemDescription,
    ItemGroup,
    ItemTitle,
} from "@/components/ui/item";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { RecordCard, RecordCardId } from "@/components/ui/record-card";
import { ActionsCard } from "@/components/ui/record-card-actions";
import { Separator } from "@/components/ui/separator";
import {
    DEFAULT_SKILL_CHECK_RESULT_LABELS,
    type SkillCheckResultOption,
    type SkillCheckResultValue,
} from "@/lib/schemas/skill-check";
import { cn } from "@/lib/utils";
import { SkillTrack_CheckRow } from "@/modules/skill-track/components/check-row";
import {
    StatusBadge,
    type CompetencyStatus,
} from "@/modules/skill-track/components/reports/competency-status";

// ── Made-up data ─────────────────────────────────────────────────────────────────────────────

const RESULT_OPTIONS: SkillCheckResultOption[] = (
    ["NotTaught", "Fail", "Pass", "StrongPass"] as const
).map((value) => ({ value, label: DEFAULT_SKILL_CHECK_RESULT_LABELS[value] }));
const resultLabel = (value: SkillCheckResultValue) => DEFAULT_SKILL_CHECK_RESULT_LABELS[value];

const SESSION = "March Skills Session";

const LADDERS = ["Climb ladder", "Inspect a ladder", "Raise extension ladder", "Secure ladder"];
const SEARCH = ["Line and hail search", "Map site", "Rubble crawl"];

const PEOPLE = [
    "Aroha Ngata",
    "Hemi Parata",
    "Kiri Rāwiri",
    "Mere Tane",
    "Sam Tuhiwai",
    "Tom Fale",
    "Wiremu Pōtae",
];

type Checks = Record<string, SkillCheckResultValue | undefined>;

// ── App shell copies ─────────────────────────────────────────────────────────────────────────

/** The app's navbar (`AppNavbar`), drawn: no menus behind the icons. */
function Navbar() {
    return (
        <div className="flex h-(--header-height) shrink-0 items-center border-b bg-navbar px-2 md:px-4">
            <div className="flex w-full items-center gap-1">
                <PanelLeftIcon className="size-4" aria-hidden />
                <Separator orientation="vertical" className="mx-2.5 data-vertical:h-5" />
                <Image
                    src="/avut-logo.svg"
                    alt=""
                    width={84}
                    height={28}
                    className="shrink-0 dark:invert"
                />
                <div className="ml-auto flex items-center gap-4 [&_svg]:size-4">
                    <BellIcon aria-hidden />
                    <SunIcon aria-hidden className="dark:hidden" />
                    <MoonIcon aria-hidden className="hidden dark:block" />
                    <CircleUserRoundIcon aria-hidden />
                    <Separator orientation="vertical" className="data-vertical:h-5" />
                    <CircleHelpIcon aria-hidden />
                </div>
            </div>
        </div>
    );
}

/** The trail and header every Skill Track session page starts with (`Saratoga`). */
function PageHeader({ title, trail }: { title: string; trail: string[] }) {
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {trail.map((crumb, i) => (
                    <span key={crumb} className="flex items-center gap-1.5">
                        {i > 0 && <ChevronRightIcon className="size-3.5" aria-hidden />}
                        {crumb}
                    </span>
                ))}
            </div>
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
                {/* Only the sheet's icon on a phone, as in the app. */}
                <span className="inline-flex h-8 items-center gap-2 rounded-md border bg-background px-2.5 text-sm font-medium shadow-xs @max-[40rem]:px-2">
                    <SlidersHorizontalIcon className="size-4" aria-hidden />
                    <span className="@max-[40rem]:hidden">Options</span>
                </span>
            </div>
        </div>
    );
}

/**
 * A device's screen: the app at `width` CSS pixels, shrunk by `scale` to fit the page. `inert`
 * is left off so the recording rows can be tapped; the chrome around them has nothing to press.
 */
function AppScreen({
    width,
    height,
    scale,
    className,
    children,
}: {
    width: number;
    height: number;
    /** A fixed shrink; leave it out and set `zoom` per breakpoint in `className` instead. */
    scale?: number;
    className?: string;
    children: ReactNode;
}) {
    const style: CSSProperties = { width, height, zoom: scale };
    return (
        <div
            style={style}
            className={cn("@container flex flex-col overflow-hidden bg-page text-left", className)}
        >
            <Navbar />
            <div className="flex-1 overflow-hidden px-2 py-4 md:px-4">{children}</div>
        </div>
    );
}

function PhoneFrame({ children, caption }: { children: ReactNode; caption?: string }) {
    return (
        <figure className="flex flex-col items-center gap-3">
            {/* The body stays dark in both themes, as a phone's does. */}
            <div className="overflow-hidden rounded-[2.25rem] border-[7px] border-neutral-800 shadow-lg dark:border-neutral-700">
                {children}
            </div>
            {caption && (
                <figcaption className="text-sm text-muted-foreground">{caption}</figcaption>
            )}
        </figure>
    );
}

function TabletFrame({ children }: { children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-[1.75rem] border-[10px] border-neutral-800 shadow-lg dark:border-neutral-700">
            {children}
        </div>
    );
}

// ── Planning ─────────────────────────────────────────────────────────────────────────────────

const ROSTER = [
    "Ana Silva",
    "Aroha Ngata",
    "Callum Hartley",
    "Hemi Parata",
    "Kiri Rāwiri",
    "Mere Tane",
    "Sam Tuhiwai",
    "Tom Fale",
    "Wiremu Pōtae",
];

const SKILL_GROUPS = [
    { label: "Light Rescue · Ladders", skills: LADDERS },
    { label: "Light Rescue · Search Techniques", skills: SEARCH },
];

type Picked = Record<string, boolean>;

/** A dialog's shell (`DialogContent`, `DialogHeader`, `DialogBody`, `DialogFooter`), not modal. */
function DialogCard({
    title,
    description,
    children,
    className,
}: {
    title: string;
    description: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                "flex w-md flex-col overflow-hidden rounded-xl bg-popover text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 [--popover:var(--popover-overlay)] dark:ring-foreground/15",
                className,
            )}
        >
            <div className="relative flex shrink-0 flex-col gap-2 p-4">
                <div className="font-heading text-base leading-none font-medium">{title}</div>
                <div className="text-sm text-muted-foreground">{description}</div>
                <XIcon className="absolute top-3 right-3 size-4 opacity-70" aria-hidden />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4">{children}</div>
            <div className="flex shrink-0 justify-end gap-2 border-t bg-muted/50 px-4 py-3">
                <Button variant="outline" tabIndex={-1}>
                    Cancel
                </Button>
                <Button tabIndex={-1}>Save</Button>
            </div>
        </div>
    );
}

/** One collapsible group of a session dialog's checklist, open, with its "x of y selected". */
function PickGroup({
    label,
    items,
    picked,
    setPicked,
}: {
    label: string;
    items: string[];
    picked: Picked;
    setPicked: (update: (prev: Picked) => Picked) => void;
}) {
    const count = items.filter((i) => picked[i]).length;
    return (
        <div>
            <div className="flex w-full items-center justify-between gap-2 border-b pb-1 font-semibold">
                <span>{label}</span>
                <span className="flex items-center gap-2 text-sm font-normal text-muted-foreground">
                    {count} of {items.length} selected
                    <ChevronDownIcon className="size-4 rotate-180" aria-hidden />
                </span>
            </div>
            <FieldGroup className="pt-4">
                {items.map((item) => (
                    <Field key={item} orientation="horizontal">
                        <Checkbox
                            aria-label={item}
                            checked={!!picked[item]}
                            onCheckedChange={(checked) =>
                                setPicked((prev) => ({ ...prev, [item]: checked === true }))
                            }
                        />
                        <FieldLabel className="font-normal">{item}</FieldLabel>
                    </Field>
                ))}
            </FieldGroup>
        </div>
    );
}

function CountTile({ count, noun }: { count: number; noun: string }) {
    return (
        <Item variant="outline" role="listitem">
            <ItemContent>
                <ItemTitle>
                    {count} {noun}
                </ItemTitle>
                <ItemDescription>assigned to the session</ItemDescription>
            </ItemContent>
            <ItemActions>
                <ChevronRightIcon className="size-4 text-muted-foreground" />
            </ItemActions>
        </Item>
    );
}

/** The session page: its record card, and the Record card and contents tiles beside it. */
function SessionPage({ people, skills }: { people: number; skills: number }) {
    return (
        <div className="space-y-2">
            <div className="text-xs text-muted-foreground">Skill Check Sessions</div>
            <h3 className="text-xl font-semibold tracking-tight">{SESSION}</h3>
            <div className="grid grid-cols-[2fr_1fr] items-start gap-4">
                <RecordCard
                    label="Session"
                    action={<PencilIcon className="m-2 size-4" aria-hidden />}
                >
                    <CardContent>
                        <DataList>
                            <RecordCardId label="Session ID" id="q8Zt2mWc4LxN0bVa" />
                            <DataItem>
                                <DataItemTitle>Name</DataItemTitle>
                                <DataItemValue>{SESSION}</DataItemValue>
                            </DataItem>
                            <DataItem>
                                <DataItemTitle>When</DataItemTitle>
                                <DataItemValue>Sat 14 Mar 2026 · 09:00 – 12:00</DataItemValue>
                            </DataItem>
                            <DataItem>
                                <DataItemTitle>Team</DataItemTitle>
                                <DataItemValue>Response Team</DataItemValue>
                            </DataItem>
                            <DataItem>
                                <DataItemTitle>Notes</DataItemTitle>
                                <DataItemValue>
                                    Ladders and search refresher. Bring PPE.
                                </DataItemValue>
                            </DataItem>
                        </DataList>
                    </CardContent>
                </RecordCard>
                <div className="flex flex-col gap-4">
                    <ActionsCard
                        title="Record"
                        description="Record checks one person at a time, or one skill across everyone."
                    >
                        <Button variant="outline" tabIndex={-1}>
                            <UserIcon aria-hidden /> Record by person
                        </Button>
                        <Button variant="outline" tabIndex={-1}>
                            <ListChecksIcon aria-hidden /> Record by skill
                        </Button>
                    </ActionsCard>
                    <ItemGroup className="gap-2" role="list">
                        <CountTile count={people} noun="Personnel" />
                        <CountTile count={skills} noun="Skills" />
                        <CountTile count={2} noun="Assessors" />
                    </ItemGroup>
                </div>
            </div>
        </div>
    );
}

/**
 * Planning a session: the session page, with its Change personnel and Change skills dialogs in
 * front. Ticking a box updates the dialog's count and the page's tiles, though in the app the
 * tiles change only once the dialog is saved.
 */
export function PlanDemo() {
    const [people, setPeople] = useState<Picked>(
        Object.fromEntries(ROSTER.map((p, i) => [p, i % 3 !== 2])),
    );
    const [skills, setSkills] = useState<Picked>(
        Object.fromEntries([...LADDERS, ...SEARCH].map((s) => [s, LADDERS.includes(s)])),
    );
    const count = (picked: Picked) => Object.values(picked).filter(Boolean).length;
    return (
        <div
            role="group"
            aria-label="Planning a skill check session: choosing who is assessed and which skills. The checkboxes work, but nothing is saved."
            // The dialogs overlap over the record card, leaving the tiles beside it in view.
            className="relative flex flex-col items-center gap-6 lg:block lg:pb-36"
        >
            <div className="hidden overflow-hidden rounded-xl border shadow-lg lg:block">
                <AppScreen width={1100} height={560} scale={0.6}>
                    <SessionPage people={count(people)} skills={count(skills)} />
                </AppScreen>
            </div>
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start lg:absolute lg:top-24 lg:-left-4 lg:gap-0">
                <DialogCard
                    title="Change personnel"
                    description="Choose who is assessed in this session."
                    className="[zoom:0.75] lg:[zoom:0.62]"
                >
                    <PickGroup
                        label="Response Team"
                        items={ROSTER}
                        picked={people}
                        setPicked={setPeople}
                    />
                </DialogCard>
                <DialogCard
                    title="Change skills"
                    description="Choose the skills assessed in this session."
                    className="[zoom:0.75] lg:-ml-52 lg:mt-24 lg:[zoom:0.62]"
                >
                    <PickGroup
                        label={SKILL_GROUPS[0]!.label}
                        items={SKILL_GROUPS[0]!.skills}
                        picked={skills}
                        setPicked={setSkills}
                    />
                    <PickGroup
                        label={SKILL_GROUPS[1]!.label}
                        items={SKILL_GROUPS[1]!.skills}
                        picked={skills}
                        setPicked={setSkills}
                    />
                </DialogCard>
            </div>
        </div>
    );
}

// ── Recording ────────────────────────────────────────────────────────────────────────────────

function GroupSection({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="space-y-6">
            <div className="border-b pb-1 font-semibold">{label}</div>
            <div className="flex flex-col gap-5">{children}</div>
        </div>
    );
}

function DemoRow({
    title,
    checks,
    setChecks,
    other,
}: {
    title: string;
    checks: Checks;
    setChecks: (update: (prev: Checks) => Checks) => void;
    other?: { assessorName: string; result: SkillCheckResultValue | undefined };
}) {
    const result = checks[title];
    return (
        <SkillTrack_CheckRow
            title={title}
            check={result ? { result, notes: "" } : null}
            pending={undefined}
            resultOptions={RESULT_OPTIONS}
            resultLabel={resultLabel}
            otherChecks={
                other?.result ? [{ assessorName: other.assessorName, result: other.result }] : []
            }
            onRecord={({ result }) => setChecks((prev) => ({ ...prev, [title]: result }))}
            onRemove={() => setChecks((prev) => ({ ...prev, [title]: undefined }))}
            onOpenDialog={() => {}}
        />
    );
}

/** Assess by Person at phone width: the Person select above that person's skills. */
function AssessByPersonPhone({
    person,
    checks,
    setChecks,
    otherName,
    otherChecks,
}: {
    person: string;
    checks: Checks;
    setChecks: (update: (prev: Checks) => Checks) => void;
    otherName?: string;
    otherChecks?: Checks;
}) {
    return (
        <div className="space-y-2">
            <PageHeader title="Assess by Person" trail={["Skill Check Sessions", SESSION]} />
            <div className="flex flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <div className="flex flex-col gap-2">
                    <div className="text-sm font-medium">Person</div>
                    <div className="flex h-9 items-center justify-between rounded-md border bg-transparent px-3 text-sm shadow-xs">
                        {person}
                        <ChevronRightIcon className="size-4 rotate-90 opacity-50" aria-hidden />
                    </div>
                </div>
                <Separator />
                <GroupSection label="Light Rescue · Ladders">
                    {LADDERS.map((skill) => (
                        <DemoRow
                            key={skill}
                            title={skill}
                            checks={checks}
                            setChecks={setChecks}
                            other={
                                otherName
                                    ? { assessorName: otherName, result: otherChecks?.[skill] }
                                    : undefined
                            }
                        />
                    ))}
                </GroupSection>
            </div>
        </div>
    );
}

/** Assess by Skill at tablet width: the skills pane beside everyone's rows for one skill. */
function AssessBySkillTablet() {
    const [checks, setChecks] = useState<Checks>({
        "Aroha Ngata": "Pass",
        "Hemi Parata": "Pass",
        "Kiri Rāwiri": "Fail",
        "Mere Tane": "StrongPass",
    });
    const priya: Checks = { "Hemi Parata": "Pass", "Sam Tuhiwai": "Pass" };
    return (
        <div className="space-y-2">
            <PageHeader title="Assess by Skill" trail={["Skill Check Sessions", SESSION]} />
            <div className="grid grid-cols-[1fr_auto_2fr] gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <div className="space-y-4">
                    {[
                        { label: "Light Rescue · Ladders", skills: LADDERS },
                        { label: "Light Rescue · Search Techniques", skills: SEARCH },
                    ].map((group) => (
                        <div key={group.label} className="space-y-2">
                            <div className="border-b pb-1 font-semibold">{group.label}</div>
                            <ItemGroup>
                                {group.skills.map((skill) => (
                                    <Item
                                        key={skill}
                                        data-active={skill === "Climb ladder" || undefined}
                                    >
                                        <ItemContent>
                                            <ItemTitle>{skill}</ItemTitle>
                                        </ItemContent>
                                        <ItemActions>
                                            <ChevronRightIcon className="size-4 text-muted-foreground" />
                                        </ItemActions>
                                    </Item>
                                ))}
                            </ItemGroup>
                        </div>
                    ))}
                </div>
                <Separator orientation="vertical" />
                <div className="flex flex-col gap-5">
                    {PEOPLE.map((person) => (
                        <DemoRow
                            key={person}
                            title={person}
                            checks={checks}
                            setChecks={setChecks}
                            other={{ assessorName: "Priya Shah", result: priya[person] }}
                        />
                    ))}
                </div>
            </div>
        </div>
    );
}

/** The devices row: a tablet on Assess by Skill, with a phone on Assess by Person in front. */
export function DevicesDemo() {
    const [checks, setChecks] = useState<Checks>({
        "Climb ladder": "Pass",
        "Inspect a ladder": "Fail",
    });
    return (
        <div
            role="group"
            aria-label="Skill Track on a tablet and a phone. The Pass and Fail buttons work, but nothing is saved."
            // The phone sits over the tablet's skills pane, leaving its recording rows in view.
            className="relative flex justify-center lg:block lg:pb-36 lg:pl-28"
        >
            <div className="hidden lg:block">
                <TabletFrame>
                    <AppScreen width={1024} height={640} scale={0.58}>
                        <AssessBySkillTablet />
                    </AppScreen>
                </TabletFrame>
            </div>
            <div className="lg:absolute lg:bottom-0 lg:left-0">
                <PhoneFrame>
                    <AppScreen width={390} height={560} scale={0.68}>
                        <AssessByPersonPhone
                            person="Aroha Ngata"
                            checks={checks}
                            setChecks={setChecks}
                        />
                    </AppScreen>
                </PhoneFrame>
            </div>
        </div>
    );
}

// ── Collaborating ────────────────────────────────────────────────────────────────────────────

/** The resolve-conflict dialog's body (`SkillsModule_ResolveConflict_Dialog`), on a card. */
function ConflictCard({
    person,
    skill,
    checks,
}: {
    person: string;
    skill: string;
    checks: { assessor: string; result: SkillCheckResultValue; time: string }[];
}) {
    const [choice, setChoice] = useState<string>("");
    const pane =
        "rounded-lg border has-data-checked:border-primary/40 has-data-checked:bg-primary/5 dark:has-data-checked:border-primary/30 dark:has-data-checked:bg-primary/10";
    return (
        // Shrunk a little towards the phones' scale.
        <div
            style={{ zoom: 0.85 }}
            className="flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-5 text-left text-sm shadow-lg ring-1 ring-foreground/10"
        >
            <div className="flex flex-col gap-1">
                <div className="font-semibold">
                    {person} · {skill}
                </div>
                <div className="text-muted-foreground">
                    Pick the check to include in the approval, or exclude them all.
                </div>
            </div>
            <RadioGroup
                aria-label={`Resolution for ${person} · ${skill}`}
                value={choice}
                onValueChange={setChoice}
                className="gap-3"
            >
                <div className="grid gap-2 sm:grid-cols-2">
                    {checks.map((check) => (
                        <label
                            key={check.assessor}
                            className={cn(pane, "flex cursor-pointer flex-col overflow-hidden")}
                        >
                            <span className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2">
                                <RadioGroupItem value={check.assessor} />
                                <span className="flex grow flex-wrap justify-between gap-x-3">
                                    <span className="font-medium">{resultLabel(check.result)}</span>
                                    <span className="text-muted-foreground">{check.assessor}</span>
                                </span>
                            </span>
                            <span className="px-3 py-2 text-muted-foreground">{check.time}</span>
                        </label>
                    ))}
                </div>
                <label className={cn(pane, "flex cursor-pointer items-center gap-2 px-3 py-2")}>
                    <RadioGroupItem value="exclude" />
                    Exclude all
                </label>
            </RadioGroup>
            <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" tabIndex={-1}>
                    Cancel
                </Button>
                <Button size="sm" disabled={!choice} tabIndex={-1}>
                    Save
                </Button>
            </div>
        </div>
    );
}

/**
 * Two assessors' phones on the same person. Each phone's "Also checked by" line follows the other
 * phone's taps, as the app's does while a session is open on several devices.
 */
export function CollaborateDemo() {
    const [ben, setBen] = useState<Checks>({ "Climb ladder": "Pass", "Inspect a ladder": "Pass" });
    const [priya, setPriya] = useState<Checks>({
        "Climb ladder": "Pass",
        "Inspect a ladder": "Fail",
        "Secure ladder": "Pass",
    });
    // The first skill they disagree on is what the review would ask about.
    const conflict = LADDERS.find((s) => ben[s] && priya[s] && ben[s] !== priya[s]);
    return (
        <div
            role="group"
            aria-label="Two assessors recording the same person on their own phones, and the review asking which check to keep where they disagree. The Pass and Fail buttons work, but nothing is saved."
            // Phones side by side from `md`, with the review below them; all three in a row from `lg`.
            className="grid grid-cols-1 items-center justify-items-center gap-8 md:grid-cols-2 lg:grid-cols-[auto_1fr_auto]"
        >
            <PhoneFrame caption="Ben's phone">
                <AppScreen width={390} height={540} scale={0.68}>
                    <AssessByPersonPhone
                        person="Aroha Ngata"
                        checks={ben}
                        setChecks={setBen}
                        otherName="Priya Shah"
                        otherChecks={priya}
                    />
                </AppScreen>
            </PhoneFrame>
            <div className="flex w-full flex-col items-center gap-3 md:order-last md:col-span-2 lg:order-none lg:col-span-1">
                {conflict ? (
                    <ConflictCard
                        key={conflict}
                        person="Aroha Ngata"
                        skill={conflict}
                        checks={[
                            { assessor: "Ben Walker", result: ben[conflict]!, time: "19:42" },
                            { assessor: "Priya Shah", result: priya[conflict]!, time: "19:44" },
                        ]}
                    />
                ) : (
                    <div className="w-full max-w-md rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
                        Ben and Priya agree on everything they&apos;ve both checked, so there&apos;s
                        nothing to resolve.
                    </div>
                )}
                <p className="text-sm text-muted-foreground">At review</p>
            </div>
            <PhoneFrame caption="Priya's phone">
                <AppScreen width={390} height={540} scale={0.68}>
                    <AssessByPersonPhone
                        person="Aroha Ngata"
                        checks={priya}
                        setChecks={setPriya}
                        otherName="Ben Walker"
                        otherChecks={ben}
                    />
                </AppScreen>
            </PhoneFrame>
        </div>
    );
}

// ── Reporting ────────────────────────────────────────────────────────────────────────────────

const REPORT: {
    group: string;
    rows: { skill: string; status: CompetencyStatus; last: string }[];
}[] = [
    {
        group: "Light Rescue · Ladders",
        rows: [
            { skill: "Climb ladder", status: "current", last: "2026-03-10" },
            { skill: "Inspect a ladder", status: "not-competent", last: "2026-03-10" },
            { skill: "Raise extension ladder", status: "expired", last: "2025-02-11" },
            { skill: "Secure ladder", status: "current", last: "2026-03-10" },
        ],
    },
    {
        group: "Light Rescue · Search Techniques",
        rows: [
            { skill: "Line and hail search", status: "current", last: "2025-11-12" },
            { skill: "Map site", status: "current", last: "2025-11-12" },
            { skill: "Rubble crawl", status: "not-assessed", last: "" },
        ],
    },
];

/** The Personnel Competency report, on a laptop-sized screen. */
export function ReportDemo() {
    return (
        <div
            role="img"
            aria-label="An example Personnel Competency report for Aroha Ngata: each skill with its status (current, expired, not competent or not assessed) and when it was last checked."
            className="w-fit max-w-full overflow-hidden rounded-xl border shadow-lg"
        >
            {/* A narrower screen while the row is one column, shrunk to the page's width. */}
            <AppScreen
                width={720}
                height={560}
                className="[zoom:0.45] sm:[zoom:0.8] md:[zoom:0.92] lg:hidden"
            >
                <ReportPage />
            </AppScreen>
            <AppScreen width={1100} height={560} scale={0.62} className="hidden lg:flex">
                <ReportPage />
            </AppScreen>
        </div>
    );
}

function ReportPage() {
    const head =
        "h-9 border-b px-3 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase";
    return (
        <div className="space-y-2">
            <div className="text-xs text-muted-foreground">Skills Reports</div>
            <h3 className="text-xl font-semibold tracking-tight">Personnel Competency Report</h3>
            <div className="text-sm text-muted-foreground">
                <div>Aroha Ngata, 7 skills</div>
                <div>4 current, 1 expired, 1 not competent, 1 not assessed</div>
            </div>
            <table className="w-full overflow-hidden rounded-md border bg-card text-sm">
                <thead>
                    <tr>
                        <th className={head}>Skill</th>
                        <th className={cn(head, "w-48 text-center")}>Status</th>
                        <th className={cn(head, "w-48 text-center")}>Last checked</th>
                    </tr>
                </thead>
                {REPORT.map((section) => (
                    <tbody key={section.group}>
                        <tr>
                            <td
                                colSpan={3}
                                className="border-b bg-muted px-3 py-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase"
                            >
                                {section.group}
                            </td>
                        </tr>
                        {section.rows.map((row) => (
                            <tr key={row.skill} className="border-b last:border-b-0">
                                <td className="px-3 py-2">{row.skill}</td>
                                <td className="px-3 py-2 text-center">
                                    <StatusBadge status={row.status} />
                                </td>
                                <td className="px-3 py-2 text-center text-muted-foreground">
                                    {row.last}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                ))}
            </table>
        </div>
    );
}
