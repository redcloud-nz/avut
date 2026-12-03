/*
 *  Copyright (c) 2025 A.V.U.T. Project.
 *  Licensed under the MIT License. See LICENSE.md in the project root for license information.
 */

import { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import { createTrpcRouter } from "../init";

import { d4hAccessTokensRouter } from "./d4h-access-tokens-router";
import { d4hApiRouter } from "./d4h-api-router";
import { d4hNagRouter } from "./d4h-nag-router";
import { d4hTasksRouter } from "./d4h-tasks-router";
import { formsRouter } from "./forms-router";
import { historyRouter } from "./history-router";
import { i3AuditCampaignsRouter } from "./i3-audit-campaigns-router";
import { i3AuditsRouter } from "./i3-audits-router";
import { i3BundlesRouter } from "./i3-bundles-router";
import { i3Router } from "./i3-router";
import { invitationsRouter } from "./invitations-router";
import { notificationsRouter } from "./notification-router";
import { organizationGroupsRouter } from "./organization-groups-router";
import { organizationNotesRouter } from "./organization-notes-router";
import { organizationsRouter } from "./organizations-router";
import { personnelRouter } from "./personnel-router";
import { publicFormsRouter } from "./public-forms-router";
import { settingsRouter } from "./settings-router";
import { skillCheckSessionsRouter } from "./skill-check-sessions-router";
import { skillChecksRouter } from "./skill-checks-router";
import { skillPackageBuilderRouter } from "./skill-package-builder-router";
import { skillPackageSubscriptionsRouter } from "./skill-package-subscriptions-router";
import { teamUsersRouter } from "./team-users-router";
import { teamsRouter } from "./teams-router";
import { trashRouter } from "./trash-router";
import { userNotesRouter } from "./user-notes-router";
import { userRouter } from "./user-router";
import { usersRouter } from "./users-router";
import { whatsNewRouter } from "./whats-new-router";

export const appRouter = createTrpcRouter({
    d4hAccessTokens: d4hAccessTokensRouter,
    d4hApi: d4hApiRouter,
    d4hNag: d4hNagRouter,
    d4hTasks: d4hTasksRouter,
    forms: formsRouter,
    history: historyRouter,
    i3: i3Router,
    i3AuditCampaigns: i3AuditCampaignsRouter,
    i3Audits: i3AuditsRouter,
    i3Bundles: i3BundlesRouter,
    invitations: invitationsRouter,
    notifications: notificationsRouter,
    organizationGroups: organizationGroupsRouter,
    organizationNotes: organizationNotesRouter,
    organizations: organizationsRouter,
    personnel: personnelRouter,
    publicForms: publicFormsRouter,
    settings: settingsRouter,
    skillCheckSessions: skillCheckSessionsRouter,
    skillChecks: skillChecksRouter,
    skillPackageBuilder: skillPackageBuilderRouter,
    skillPackageSubscriptions: skillPackageSubscriptionsRouter,
    teamUsers: teamUsersRouter,
    teams: teamsRouter,
    trash: trashRouter,
    user: userRouter,
    userNotes: userNotesRouter,
    users: usersRouter,
    whatsNew: whatsNewRouter,
});

export type AppRouter = typeof appRouter;

export type RouterInput = inferRouterInputs<AppRouter>;
export type RouterOutput = inferRouterOutputs<AppRouter>;
