/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { serverEnv } from "@/server/env";

import "server-only";

import { decryptValue, encryptValue } from "@/server/encrypt-value";

/**
 * Encrypt the given text for storage in the database. This function retrieves the encryption secret from the environment variable `DB_ENCRYPTION_SECRET` and uses it to encrypt the text. The encrypted value is returned as a Base64 string. If the environment variable is not set, an error is thrown.
 * @param text The plaintext to encrypt.
 * @returns The encrypted value as a Base64 string.
 * @throws Error if the encryption secret is not set or invalid.
 */
export function encryptDBValue(text: string): string {
    const secret = serverEnv.DB_ENCRYPTION_SECRET;
    if (!secret) {
        throw new Error("DB_ENCRYPTION_SECRET environment variable is not set.");
    }
    return encryptValue(text, secret);
}

/**
 * Decrypt the given ciphertext retrieved from the database. This function retrieves the decryption secret from the environment variable `DB_ENCRYPTION_SECRET` and uses it to decrypt the ciphertext. The input is expected to be a Base64 string that contains the concatenated initialization vector (IV), encrypted data, and authentication tag. The decrypted plaintext is returned as a string. If the environment variable is not set or if decryption fails, an error is thrown.
 * @param ciphertext The encrypted value as a Base64 string.
 * @returns The decrypted plaintext.
 * @throws Error if the decryption secret is not set, invalid, or if decryption fails.
 */
export function decryptDBValue(ciphertext: string): string {
    const secret = serverEnv.DB_ENCRYPTION_SECRET;
    if (!secret) {
        throw new Error("DB_ENCRYPTION_SECRET environment variable is not set.");
    }
    return decryptValue(ciphertext, secret);
}
