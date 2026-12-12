/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

/**
 * The fixed ids of the demo D4H server's records. Each kind of record has its own band, so an id
 * seen in the app or a log says which fixture it came from.
 */
export const DemoD4HIds = {
    /** The D4H account behind the demo token's whoami. */
    account: 9050,
    organisation: 9000,
    team: 9100,
    /** `member(i)` is the member for `PERSONNEL_NAMES[i]`. */
    memberBase: 9200,
    member: (personIndex: number) => 9200 + personIndex,
    /** Categories `9300…`, kinds `9310…`, brands `9330…`, models `9340…`. */
    catalogueBase: 9300,
    locationBase: 9400,
    itemBase: 9500,
    activityBase: 9800,
    attendanceBase: 9900,
} as const;

export const DEMO_D4H_TIMEZONE = "Pacific/Auckland";

/** The subdomain D4H web-app links for the demo team are built on. */
export const DEMO_D4H_TEAM_SUBDOMAIN = "erehwon-demo";
