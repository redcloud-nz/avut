/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * The home page's main section: Skill Track, the tool AVUT was built for, in four rows (plan a
 * session, assess on any device, assess together, know who's current), each with a picture built from Skill
 * Track's real components (demo-skill-track.tsx). The rest of AVUT is one line pointing to
 * /features, passed in as `children`.
 */

import type { ReactNode } from "react";

import {
    CollaborateDemo,
    DevicesDemo,
    PlanDemo,
    ReportDemo,
} from "@/components/marketing/demo-skill-track";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { cn } from "@/lib/utils";

function RowText({ title, children }: { title: string; children: ReactNode }) {
    return (
        <div className="flex max-w-md flex-col gap-3">
            <h3 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance md:text-3xl">
                {title}
            </h3>
            <div className="flex flex-col gap-3 leading-relaxed text-muted-foreground text-pretty">
                {children}
            </div>
        </div>
    );
}

const TRY_IT = <p className="text-sm">Try it: the Pass and Fail buttons work. Nothing is saved.</p>;
const TRY_TICKING = <p className="text-sm">Try it: the checkboxes work. Nothing is saved.</p>;

export function SkillTrackStory({ children }: { children?: ReactNode }) {
    return (
        <section
            id="skill-track"
            className={cn(
                PUBLIC_CONTAINER,
                "flex scroll-mt-20 flex-col gap-20 py-16 md:gap-28 md:py-24",
            )}
        >
            <div className="flex max-w-2xl flex-col gap-4">
                <h2 className="font-display text-4xl leading-[0.95] font-semibold tracking-tight text-balance md:text-5xl">
                    Skill checks, from planning to who&apos;s current.
                </h2>
                <p className="text-lg leading-relaxed text-muted-foreground text-pretty">
                    Skill Track is why AVUT exists: plan a session, check your team&apos;s skills as
                    they train, and always know who&apos;s current.
                </p>
            </div>

            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
                <RowText title="Pick the people and skills.">
                    <p>
                        Set up a session for a team, choose who&apos;s being assessed and which
                        skills to check, and assign the assessors.
                    </p>
                    {TRY_TICKING}
                </RowText>
                <PlanDemo />
            </div>

            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
                <RowText title="On whatever's to hand.">
                    <p>
                        Assess person by person or skill by skill, on a phone at the scene or a
                        tablet on the bench. The page fits the screen it&apos;s on.
                    </p>
                    {TRY_IT}
                </RowText>
                <DevicesDemo />
            </div>

            <div className="flex flex-col gap-10">
                <RowText title="Several assessors, one session.">
                    <p>
                        Each assessor records on their own device and sees the others&apos; results
                        as they go. Where two disagree, the review asks which check to keep before
                        the session is approved.
                    </p>
                    {TRY_IT}
                </RowText>
                <CollaborateDemo />
            </div>

            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
                <RowText title="Know who's current.">
                    <p>
                        Each skill has its own reassessment frequency, so expiry takes care of
                        itself. Report by person, by skill or by team.
                    </p>
                </RowText>
                <ReportDemo />
            </div>

            {children}
        </section>
    );
}
