/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { customAlphabet } from "nanoid";
import * as z from "zod";

const alphabet = customAlphabet(
    "1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
    16,
);

export function nanoId8() {
    return alphabet(8);
}

export function nanoId16() {
    return alphabet(16);
}

export function validateNanoid8(id: string) {
    return id.length === 8 && /^[0-9A-Za-z]+$/.test(id);
}

export function validateNanoid16(id: string) {
    return id.length === 16 && /^[0-9A-Za-z]+$/.test(id);
}

export const EMPTY = "" as string & z.BRAND<"Empty">;
