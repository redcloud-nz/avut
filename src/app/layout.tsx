/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 *  Path: /
 */

import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Jersey_10, Saira_Semi_Condensed } from "next/font/google";

import { RootProviders } from "@/components/providers/root-providers";
import { cn } from "@/lib/utils";

import "./globals.css";

// Body text everywhere: engineered and a little industrial, so it sits well under the headings.
const plexSans = IBM_Plex_Sans({
    subsets: ["latin"],
    weight: ["400", "500", "600", "700"],
    variable: "--font-plex-sans",
});
const plexMono = IBM_Plex_Mono({
    subsets: ["latin"],
    weight: ["400", "500", "600"],
    variable: "--font-plex-mono",
});
// Headings, in the app and on the public pages (`font-heading`, `font-display`).
const sairaSemiCondensed = Saira_Semi_Condensed({
    subsets: ["latin"],
    weight: ["500", "600", "700"],
    variable: "--font-saira-semi-condensed",
});

const jersey10 = Jersey_10({
    subsets: ["latin"],
    variable: "--font-jersey-10",
    weight: ["400"],
});

export const metadata: Metadata = {
    applicationName: "AVUT",
    title: {
        template: "%s | AVUT",
        default: "AVUT",
    },
    description: "Assorted Vaguely Useful Tools",
};

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    // Without this, Chrome on Android only shrinks the visual viewport when the
    // on-screen keyboard opens — the layout viewport (and `dvh` units) stay full-height,
    // so fixed-position dialogs centered on 100dvh can end up with their lower fields
    // behind the keyboard. "resizes-content" makes the layout viewport shrink too.
    interactiveWidget: "resizes-content",
};

export default function Root_Layout(props: LayoutProps<"/">) {
    return (
        <html
            lang="en"
            suppressHydrationWarning
            className={cn(
                plexSans.variable,
                plexMono.variable,
                sairaSemiCondensed.variable,
                jersey10.variable,
            )}
        >
            <body className="font-sans antialiased">
                <RootProviders>{props.children}</RootProviders>
            </body>
        </html>
    );
}
