/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Fonts only the public pages use. Each public layout puts `publicFonts` on its outer element,
 * so the face is fetched there and nowhere in the app. `font-display` (globals.css) reads it.
 */

import { Saira_Semi_Condensed } from "next/font/google";

const sairaSemiCondensed = Saira_Semi_Condensed({
    subsets: ["latin"],
    weight: ["500", "600", "700"],
    variable: "--font-saira-semi-condensed",
});

export const publicFonts = sairaSemiCondensed.variable;
