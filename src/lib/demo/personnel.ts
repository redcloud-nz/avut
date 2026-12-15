/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/** The fictional demo personnel, shared by the demo seed and the demo D4H server. */

export const EMAIL_DOMAIN = "demo.avut.nz";

/**
 * 32 responders — a mix of English, New Zealand and European names, so the roster
 * looks like a real CDEM team rather than a generated grid. Written out literally
 * rather than assembled from name pools: the pairings stay plausible, and the list
 * is stable without depending on the PRNG.
 */
export const PERSONNEL_NAMES = [
    "Harriet Blackwood",
    "Aroha Te Whata",
    "Douglas Renshaw",
    "Lukas Brandt",
    "Oliver Pennington",
    "Rewi Panapa",
    "Sofia Marchetti",
    "Rosie Fairbairn",
    "Mereana Kingi",
    "Anneke de Vries",
    "Callum Hartley",
    "Tama Ropata",
    "Mateusz Kowalczyk",
    "Imogen Radcliffe",
    "Kahurangi Waititi",
    "Camille Fourcade",
    "Toby Winslow",
    "Manaia Tukaki",
    "Jonas Lindqvist",
    "Eleanor Whitcombe",
    "Hine Paraone",
    "Marek Dvorak",
    "George Ashworth",
    "Rangi Ngawaka",
    "Ines Oliveira",
    "Freya Milburn",
    "Anaru Heremaia",
    "Katarina Novak",
    "Martha Sedgwick",
    "Moana Rahui",
    "Pieter Janssen",
    "Wiremu Tahau",
] as const;

/** `Aroha Te Whata` -> `aroha.tewhata` — diacritics stripped, surname spaces closed up. */
export function emailLocalPart(name: string): string {
    const [first, ...rest] = name.split(" ");
    const ascii = (s: string) =>
        s
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "") // combining diacritical marks
            .replace(/[^a-zA-Z]/g, "")
            .toLowerCase();
    return `${ascii(first)}.${ascii(rest.join(""))}`;
}
