/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Calls `onHide` when the browser hides the page: a tab or app switch, a reload or a close. Not on
 * an in-app navigation.
 */
export function useOnPageHide(onHide: () => void) {
    const handleHide = useEffectEvent(onHide);

    useEffect(() => {
        const onPageHide = () => handleHide();
        const onVisibilityChange = () => {
            if (document.visibilityState === "hidden") handleHide();
        };
        window.addEventListener("pagehide", onPageHide);
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => {
            window.removeEventListener("pagehide", onPageHide);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }, []);
}
