/*
 *  Copyright (c) 2026 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */
"use client";

import { StatCard, StatCardGrid } from "@/components/ui/stat-card";

interface SessionReviewSummaryProps {
    /** Distinct assessee and skill pairs with a live check: two assessors on one pair count once. */
    uniqueCheckCount: number;
    /** People with at least one live check. */
    personnelCount: number;
    /** Skills with at least one live check. */
    skillCount: number;
    /** The share of counted assessee and skill pairs with a live check, as a whole percentage. */
    coveragePercent: number;
}

/**
 * The review page's summary strip: four tiles above the cards. Personnel, Skills and Coverage link
 * to the Personnel and Skills cards.
 */
export function SkillTrack_SessionReview_Summary({
    uniqueCheckCount,
    personnelCount,
    skillCount,
    coveragePercent,
}: SessionReviewSummaryProps) {
    return (
        <StatCardGrid>
            <StatCard value={uniqueCheckCount} label="Unique checks" />
            <StatCard value={personnelCount} label="Personnel" href="#coverage" />
            <StatCard value={skillCount} label="Skills" href="#coverage" />
            <StatCard value={`${coveragePercent}%`} label="Coverage" href="#coverage" />
        </StatCardGrid>
    );
}
