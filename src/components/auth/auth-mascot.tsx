/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 *
 * Artie beside the `/auth/*` and `/invitations/*` pages: a welcome for someone new, the key
 * everywhere else.
 */
"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";

export type AuthMascotPose = "welcome" | "login";

const WELCOME_PATHS = ["/auth/sign-up", "/auth/verify-email"];

/**
 * Each image's canvas, the box the figure fills on it (in pixels) so it can be cropped, and the
 * middle of the ground shadow, which is what gets centred: the box's own middle is pulled aside
 * by the speech bubble and the key.
 */
const POSES = {
    welcome: {
        src: "/mascot/artie-welcome.png",
        alt: "Artie the mascot, waving hello",
        canvas: { w: 1184, h: 864 },
        box: { x: 64, y: 114, w: 632, h: 691 },
        groundX: 474,
    },
    login: {
        src: "/mascot/artie-login.png",
        alt: "Artie the mascot, holding a key",
        canvas: { w: 1184, h: 864 },
        box: { x: 225, y: 76, w: 539, h: 727 },
        groundX: 403,
    },
} as const;

/**
 * Artie cropped to the figure, at a fixed height so the pose can change without a jump, and
 * shifted so the shadow sits where the frame's middle would be.
 */
export function AuthMascot({ pose }: { pose: AuthMascotPose }) {
    const { src, alt, canvas, box, groundX } = POSES[pose];
    const shift = ((box.x + box.w / 2 - groundX) / box.w) * 100;
    return (
        <div
            className="relative h-80 overflow-hidden"
            style={{ aspectRatio: `${box.w} / ${box.h}`, transform: `translateX(${shift}%)` }}
        >
            <Image
                src={src}
                alt={alt}
                width={canvas.w}
                height={canvas.h}
                loading="eager"
                // Percent margins are of the frame's width, as is the image's own width.
                style={{
                    width: `${(canvas.w / box.w) * 100}%`,
                    maxWidth: "none",
                    marginLeft: `${(-box.x / box.w) * 100}%`,
                    marginTop: `${(-box.y / box.w) * 100}%`,
                }}
            />
        </div>
    );
}

/**
 * Picks the pose from the path, for a layout that can't see which page it wraps. Render it inside
 * `<Suspense>`: on a dynamic route, reading the path blocks prerendering and fails the build.
 */
export function AuthMascot_FromPath() {
    const pathname = usePathname();
    const welcome = WELCOME_PATHS.some((p) => pathname.startsWith(p));
    return <AuthMascot pose={welcome ? "welcome" : "login"} />;
}
