/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Path: /features
 */

import Link from "next/link";

import { FEATURE_GROUPS, type Feature } from "@/components/marketing/features-content";
import { PUBLIC_CONTAINER } from "@/components/nav/public-container";
import { docsHref } from "@/lib/docs-sections";
import { Modules } from "@/lib/modules";
import { cn } from "@/lib/utils";

export const metadata = { title: "Features" };

function FeatureRow({ feature }: { feature: Feature }) {
    const mod = feature.module && Modules[feature.module];
    return (
        <li className="grid grid-cols-1 gap-x-10 gap-y-1.5 border-t border-border py-5 md:grid-cols-[16rem_1fr]">
            <div className="flex flex-col gap-1">
                <span className="font-medium">{feature.name}</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    {mod && (
                        <>
                            <mod.icon className="size-3.5" aria-hidden />
                            {mod.label}
                        </>
                    )}
                    {feature.status === "planned" && (
                        <span className="rounded border border-dashed border-muted-foreground/40 px-1.5 py-px">
                            Planned
                        </span>
                    )}
                </span>
            </div>
            <div className="flex flex-col gap-1.5">
                <p className="max-w-[62ch] leading-relaxed text-muted-foreground">
                    {feature.description}
                </p>
                {feature.note && <p className="text-sm text-muted-foreground">{feature.note}</p>}
                {feature.guide && (
                    <Link
                        href={docsHref(feature.guide)}
                        className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
                    >
                        Read the guide
                    </Link>
                )}
            </div>
        </li>
    );
}

export default function FeaturesPage() {
    return (
        <>
            <div className="border-b border-border">
                <div className={cn(PUBLIC_CONTAINER, "py-14 md:py-20")}>
                    <h1 className="font-display text-5xl leading-[0.95] font-semibold tracking-tight text-balance md:text-[4.25rem]">
                        What AVUT does.
                    </h1>
                    <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-muted-foreground text-pretty">
                        Grouped by the work it helps with. Each feature lives in a module that your
                        organisation turns on in its settings, and links to its guide.
                    </p>
                    <nav aria-label="Feature groups" className="mt-8 flex flex-wrap gap-2">
                        {FEATURE_GROUPS.map((g) => (
                            <a
                                key={g.id}
                                href={`#${g.id}`}
                                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
                            >
                                {g.title}
                            </a>
                        ))}
                    </nav>
                </div>
            </div>

            <div className={cn(PUBLIC_CONTAINER, "flex flex-col gap-16 py-16")}>
                {FEATURE_GROUPS.map((group) => (
                    <section
                        key={group.id}
                        id={group.id}
                        aria-labelledby={`${group.id}-title`}
                        className="scroll-mt-24"
                    >
                        <h2
                            id={`${group.id}-title`}
                            className="font-display text-3xl font-semibold tracking-tight md:text-4xl"
                        >
                            {group.title}
                        </h2>
                        <p className="mt-2 mb-6 text-muted-foreground">{group.intro}</p>
                        <ul className="border-b border-border">
                            {group.features.map((f) => (
                                <FeatureRow key={f.name} feature={f} />
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </>
    );
}
