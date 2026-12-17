/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /
 */

import { Cable, Tag } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { HeroMatrix } from "@/components/marketing/hero-matrix";
import { HeroEquipmentPanel, HeroRsvpPanel } from "@/components/marketing/hero-panels";
import { HeroShowcase } from "@/components/marketing/hero-showcase";
import { OssBanner } from "@/components/marketing/oss-banner";
import { SkillTrackStory } from "@/components/marketing/skill-track-story";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { hasActiveSession } from "@/server/session";

const FAQ: { q: string; a: ReactNode }[] = [
    {
        q: "Is this a real product?",
        a: "It's a real, working application and a genuine passion project. It's used, it's maintained, and it isn't a company.",
    },
    {
        q: "Can anyone sign up?",
        a: "You can create an account, but the tools only make sense inside an organisation — either you create one, or someone in your team invites you.",
    },
    {
        q: "Do I need D4H?",
        a: "Only for the equipment and attendance features, which work on your D4H records. Skill Track, Notes, the Skill Package Builder and the organisation admin don't need it.",
    },
    {
        q: "Where does our data live?",
        a: (
            <>
                In a Postgres database in Sydney (AWS ap-southeast-2), scoped per organisation. The{" "}
                <Link href="/policies/privacy" className="underline underline-offset-4">
                    privacy policy
                </Link>{" "}
                spells out what&apos;s collected and why.
            </>
        ),
    },
];

function SignedOutHeroCta() {
    return (
        <>
            <Button asChild size="lg">
                <Link href="/auth/sign-up">Sign Up</Link>
            </Button>
            <span className="text-sm text-muted-foreground">
                Already in a team? Your invite link brings you straight in.
            </span>
        </>
    );
}

/**
 * Owns its own `<Suspense>` boundary so this is the *only* dynamic part of the page; see
 * #96 for why that doesn't yet buy a cached static shell for the rest of it. `hasActiveSession()`
 * shares the header's own `cache()`-wrapped lookup for the same request.
 */
async function HeroCta() {
    if (!(await hasActiveSession())) return <SignedOutHeroCta />;
    return (
        <>
            <Button asChild size="lg">
                <Link href="/user">Open AVUT</Link>
            </Button>
            <span className="text-sm text-muted-foreground">You&apos;re signed in.</span>
        </>
    );
}

export default function HomePage() {
    return (
        <>
            <div id="top" className="scroll-mt-20 border-b border-border">
                <div
                    className={cn(
                        PUBLIC_CONTAINER,
                        "grid grid-cols-1 items-center gap-12 py-14 md:grid-cols-[1fr_minmax(0,460px)] md:py-20",
                    )}
                >
                    <div className="flex flex-col gap-6">
                        <h1 className="font-display text-5xl leading-[0.95] font-semibold tracking-tight text-balance md:text-[4.25rem]">
                            Assorted, vaguely useful tools for volunteer response teams.
                        </h1>
                        <p className="max-w-[48ch] text-lg leading-relaxed text-muted-foreground text-pretty">
                            Skill checks at training, equipment audits against D4H, reminders for
                            training RSVPs, skill packages, team notes, and more as teams ask for
                            them. Free and open source.
                        </p>
                        {/* Same trick as the header's CTA: an invisible signed-out copy holds the
                            space, so the hero doesn't move when the session check lands. */}
                        <div className="grid *:col-start-1 *:row-start-1">
                            <div
                                className="invisible flex flex-wrap items-center gap-x-4 gap-y-2.5"
                                aria-hidden
                            >
                                <SignedOutHeroCta />
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                                <Suspense fallback={null}>
                                    <HeroCta />
                                </Suspense>
                            </div>
                        </div>
                    </div>
                    <HeroShowcase
                        panels={[
                            { id: "skills", label: "Skills", content: <HeroMatrix /> },
                            {
                                id: "equipment",
                                label: "Equipment",
                                content: <HeroEquipmentPanel />,
                            },
                            { id: "rsvps", label: "RSVPs", content: <HeroRsvpPanel /> },
                        ]}
                    />
                </div>
            </div>

            <SkillTrackStory>
                <p className="border-t border-border pt-6 text-sm text-muted-foreground">
                    AVUT does more than skills: equipment audits against D4H, attendance reminders,
                    skill packages, shared notes.{" "}
                    <Link
                        href="/features"
                        className="font-medium text-foreground underline underline-offset-4"
                    >
                        See all features
                    </Link>
                </p>
            </SkillTrackStory>

            <div id="d4h" className="scroll-mt-20 border-y border-border bg-muted/40">
                <section
                    className={cn(PUBLIC_CONTAINER, "grid grid-cols-1 gap-12 py-16 md:grid-cols-2")}
                >
                    <div className="flex flex-col gap-3">
                        <h2 className="flex items-center gap-2.5 font-display text-2xl font-semibold tracking-tight md:text-3xl">
                            <Cable className="size-5 text-primary" aria-hidden />
                            Already on D4H? Connect it.
                        </h2>
                        <p className="leading-relaxed text-muted-foreground">
                            Add a D4H access token and AVUT reads your members, teams and equipment
                            straight from D4H, so nothing gets typed twice. It writes back only when
                            you act: issuing items, applying an audit&apos;s fixes, editing an item.
                            Skill Track, Notes and the Skill Package Builder work without D4H.
                        </p>
                    </div>
                    <div className="flex flex-col gap-3">
                        <h2 className="flex items-center gap-2.5 font-display text-2xl font-semibold tracking-tight md:text-3xl">
                            <Tag className="size-5 text-primary" aria-hidden />
                            Free. There&apos;s no plan to price.
                        </h2>
                        <p className="leading-relaxed text-muted-foreground">
                            No seats, no tiers, no trial clock. AVUT exists because the tools were
                            needed; if that changes you&apos;ll hear it here first, and your data
                            comes out the way it went in.
                        </p>
                    </div>
                </section>
            </div>

            <section
                id="questions"
                className={cn(
                    PUBLIC_CONTAINER,
                    "grid scroll-mt-20 grid-cols-1 gap-8 py-16 md:grid-cols-[0.8fr_1.2fr] md:gap-12 md:py-20",
                )}
            >
                <h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">
                    Questions, answered plainly.
                </h2>
                <dl className="flex flex-col border-b border-border">
                    {FAQ.map((item) => (
                        <div
                            key={item.q}
                            className="flex flex-col gap-1.5 border-t border-border py-5"
                        >
                            <dt className="font-medium">{item.q}</dt>
                            <dd className="leading-relaxed text-muted-foreground">{item.a}</dd>
                        </div>
                    ))}
                </dl>
            </section>

            <OssBanner />
        </>
    );
}
