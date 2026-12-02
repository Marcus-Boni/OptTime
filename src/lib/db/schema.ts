import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type SuggestionStatus =
  | "pending"
  | "in_review"
  | "approved"
  | "rejected"
  | "implemented";

export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";
export type InvitationRole = "admin" | "manager" | "member";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  role: text("role").default("member").notNull(),
  department: text("department"),
  jobTitle: text("job_title"),
  officeLocation: text("office_location"),
  microsoftSyncedAt: timestamp("microsoft_synced_at"),
  managerId: text("manager_id"),
  hourlyRate: integer("hourly_rate"),
  azureId: text("azure_id"),
  weeklyCapacity: integer("weekly_capacity").default(40).notNull(),
  timeDefaultView: text("time_default_view").default("week").notNull(),
  timeDefaultDuration: integer("time_default_duration").default(60).notNull(),
  timeSubmitMode: text("time_submit_mode").default("close").notNull(),
  timeDefaultBillable: boolean("time_default_billable").default(true).notNull(),
  timeAssistantEnabled: boolean("time_assistant_enabled")
    .default(true)
    .notNull(),
  timeOutlookDefaultOpen: boolean("time_outlook_default_open")
    .default(false)
    .notNull(),
  timeShowWeekends: boolean("time_show_weekends").default(true).notNull(),
  /** AI Operator autonomy level: always_ask | smart | autopilot */
  operatorMode: text("operator_mode").default("always_ask").notNull(),
  /** JSON map of action kind -> "ask" | "auto" | "never" (per-action override) */
  operatorPolicies: text("operator_policies"),
  operatorVoiceEnabled: boolean("operator_voice_enabled")
    .default(true)
    .notNull(),
  operatorVoiceLocale: text("operator_voice_locale").default("pt-BR").notNull(),
  /** Read assistant replies aloud via speech synthesis */
  operatorSpeakReplies: boolean("operator_speak_replies")
    .default(false)
    .notNull(),
  /** Receive the Monday-morning AI weekly digest by e-mail */
  digestEnabled: boolean("digest_enabled").default(true).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  /** Token for the Azure DevOps browser extension (Bearer auth) */
  extensionToken: text("extension_token").unique(),
  /** Mirror the running timer into the Teams status message (needs Presence.ReadWrite) */
  teamsStatusSyncEnabled: boolean("teams_status_sync_enabled")
    .default(false)
    .notNull(),
  /** Personal Teams incoming-webhook URL (AES-256-GCM encrypted) for direct notifications */
  teamsWebhookUrl: text("teams_webhook_url"),
  /** Pause both automatic personal Teams reminders while keeping each preference. */
  teamsAutomaticMessagesEnabled: boolean("teams_automatic_messages_enabled")
    .default(true)
    .notNull(),
  /** Receive the interactive end-of-day digest (Teams webhook or e-mail fallback) */
  eveningDigestEnabled: boolean("evening_digest_enabled")
    .default(true)
    .notNull(),
  /** Ask in the Teams app chat to log each meeting right after it ends. */
  teamsMeetingNudgeEnabled: boolean("teams_meeting_nudge_enabled")
    .default(true)
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const userRelations = relations(user, ({ many, one }) => ({
  sessions: many(session),
  accounts: many(account),
  invitationsSent: many(invitation, { relationName: "inviter" }),
  managedProjects: many(project),
  projectMemberships: many(projectMember),
  azureDevopsConfig: one(azureDevopsConfig, {
    fields: [user.id],
    references: [azureDevopsConfig.userId],
  }),
  timeEntries: many(timeEntry),
  timesheets: many(timesheet),
  activeTimer: one(activeTimer, {
    fields: [user.id],
    references: [activeTimer.userId],
  }),
  approvalsGiven: many(timesheet, { relationName: "approver" }),
  timeSuggestionFeedback: many(timeSuggestionFeedback),
  suggestions: many(suggestion),
  apiTokens: many(apiToken),
  timebotThreads: many(timebotThread),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const invitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role").notNull().default("member"),
    token: text("token").notNull().unique(),
    invitedById: text("invited_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at").notNull(),
    acceptedAt: timestamp("accepted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("invitation_token_idx").on(table.token),
    index("invitation_email_idx").on(table.email),
    index("invitation_invitedBy_idx").on(table.invitedById),
  ],
);

export const invitationRelations = relations(invitation, ({ one }) => ({
  invitedBy: one(user, {
    fields: [invitation.invitedById],
    references: [user.id],
    relationName: "inviter",
  }),
}));

// ─── Project ───────────────────────────────────────────────────────────
export type ProjectStatus = "open" | "active" | "archived" | "completed";
export type ProjectSource = "manual" | "azure-devops";

// ─── Project Scope ────────────────────────────────────────────────────

export const projectScope = pgTable(
  "project_scope",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** JSON array of stage names, e.g. ["Seguro Decisão", "Desenvolvimento"] */
    stages: text("stages").notNull().default("[]"),
    /** Default project status for projects associated with this scope */
    defaultStatus: text("default_status").notNull().default("open"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("project_scope_name_idx").on(table.name)],
);

export const projectScopeRelations = relations(projectScope, ({ many }) => ({
  projects: many(project),
}));

export const project = pgTable(
  "project",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    code: text("code").notNull().unique(),
    description: text("description"),
    clientName: text("client_name"),
    color: text("color").notNull().default("#6366f1"),
    /** open | active | archived | completed (legacy) */
    status: text("status").notNull().default("open"),
    billable: boolean("billable").notNull().default(true),
    /** Budget in hours */
    budget: integer("budget"),
    /** Origin of the project: manually created or imported from Azure DevOps */
    source: text("source").notNull().default("manual"),
    /** Azure DevOps project ID (set when imported or linked) */
    azureProjectId: text("azure_project_id"),
    /** Direct link to the Azure DevOps project */
    azureProjectUrl: text("azure_project_url"),
    /** Cover image for the project (base64 data URI or remote URL) */
    imageUrl: text("image_url"),
    managerId: text("manager_id").references(() => user.id),
    /** Linked scope (admin-managed) */
    scopeId: text("scope_id").references(() => projectScope.id, {
      onDelete: "set null",
    }),
    /** Current stage within the assigned scope */
    currentStage: text("current_stage"),
    /** Commercial responsible name */
    commercialName: text("commercial_name"),
    /** Project start date in YYYY-MM-DD format */
    startDate: text("start_date"),
    /** Project end date in YYYY-MM-DD format */
    endDate: text("end_date"),
    /** Standardized integration key for cross-app project mapping */
    integrationKey: text("integration_key"),
    /**
     * Phase number inside a project lineage. A client engagement that restarts
     * with a new budget (same Azure DevOps project) becomes phase 2, 3, …
     */
    phase: integer("phase").notNull().default(1),
    /** First phase of the lineage; null on the first phase itself */
    phaseRootId: text("phase_root_id").references(
      (): AnyPgColumn => project.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // Several phases may share an Azure DevOps project, but only one of them
    // is live (open/active) at a time: Azure-driven matching stays unambiguous.
    uniqueIndex("project_azure_id_live_unique")
      .on(table.azureProjectId)
      .where(sql`${table.status} in ('open', 'active')`),
    uniqueIndex("project_phase_root_phase_unique").on(
      table.phaseRootId,
      table.phase,
    ),
    index("project_status_idx").on(table.status),
    index("project_azure_id_idx").on(table.azureProjectId),
    index("project_manager_idx").on(table.managerId),
    index("project_scope_idx").on(table.scopeId),
  ],
);

export const projectMember = pgTable(
  "project_member",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("project_member_project_user_unique").on(
      table.projectId,
      table.userId,
    ),
    index("project_member_project_idx").on(table.projectId),
    index("project_member_user_idx").on(table.userId),
  ],
);

export const projectRelations = relations(project, ({ one, many }) => ({
  manager: one(user, {
    fields: [project.managerId],
    references: [user.id],
  }),
  scope: one(projectScope, {
    fields: [project.scopeId],
    references: [projectScope.id],
  }),
  members: many(projectMember),
  timeEntries: many(timeEntry),
}));

export const projectMemberRelations = relations(projectMember, ({ one }) => ({
  project: one(project, {
    fields: [projectMember.projectId],
    references: [project.id],
  }),
  user: one(user, {
    fields: [projectMember.userId],
    references: [user.id],
  }),
}));

// ─── Azure DevOps Config ──────────────────────────────────────────────
export const azureDevopsConfig = pgTable("azure_devops_config", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" })
    .unique(),
  organizationUrl: text("organization_url").notNull(),
  pat: text("pat").notNull(),
  commitAuthor: text("commit_author"),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const azureDevopsConfigRelations = relations(
  azureDevopsConfig,
  ({ one }) => ({
    user: one(user, {
      fields: [azureDevopsConfig.userId],
      references: [user.id],
    }),
  }),
);

// ─── Time Entry ───────────────────────────────────────────────────────
export type AzdoSyncStatus = "none" | "pending" | "synced" | "failed";

export const timeEntry = pgTable(
  "time_entry",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    timesheetId: text("timesheet_id").references(() => timesheet.id),
    description: text("description").notNull(),
    /** Date in YYYY-MM-DD format */
    date: text("date").notNull(),
    /** Duration in minutes */
    duration: integer("duration").notNull(),
    billable: boolean("billable").notNull().default(true),
    /** Azure DevOps Work Item numeric ID */
    azureWorkItemId: integer("azure_work_item_id"),
    /** Azure DevOps Work Item title (cached) */
    azureWorkItemTitle: text("azure_work_item_title"),
    /** Start time for timer-created entries */
    startTime: timestamp("start_time"),
    /** End time for timer-created entries */
    endTime: timestamp("end_time"),
    /** none | pending | synced | failed */
    azdoSyncStatus: text("azdo_sync_status").notNull().default("none"),
    /** External ID from integrating systems (e.g. opt-rh) for idempotency */
    externalId: text("external_id"),
    /** Origin system of the entry: manual | opt-rh | mcp | azure-devops */
    source: text("source").notNull().default("manual"),
    /** Soft delete timestamp */
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("time_entry_user_date_idx").on(table.userId, table.date),
    index("time_entry_project_date_idx").on(table.projectId, table.date),
    index("time_entry_timesheet_idx").on(table.timesheetId),
    index("time_entry_azure_wi_idx").on(table.azureWorkItemId),
    // Team-wide period scans (Horas da Equipe, HQ, digests) filter by date and
    // always skip soft-deleted rows, so the partial index keeps them off a seq scan.
    index("time_entry_active_date_idx")
      .on(table.date, table.userId)
      .where(sql`${table.deletedAt} is null`),
    uniqueIndex("time_entry_external_id_idx")
      .on(table.externalId)
      .where(
        sql`${table.deletedAt} is null and ${table.externalId} is not null`,
      ),
  ],
);

export const timeEntryRelations = relations(timeEntry, ({ one }) => ({
  user: one(user, {
    fields: [timeEntry.userId],
    references: [user.id],
  }),
  project: one(project, {
    fields: [timeEntry.projectId],
    references: [project.id],
  }),
  timesheet: one(timesheet, {
    fields: [timeEntry.timesheetId],
    references: [timesheet.id],
  }),
}));

// ─── Timesheet ────────────────────────────────────────────────────────
export type TimesheetStatus = "open" | "submitted" | "approved" | "rejected";
export type TimesheetPeriodType = "weekly" | "monthly";

export const timesheet = pgTable(
  "timesheet",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Period identifier: "2026-W10" for weekly, "2026-03" for monthly */
    period: text("period").notNull(),
    /** weekly | monthly */
    periodType: text("period_type").notNull().default("weekly"),
    /** Total minutes from all entries */
    totalMinutes: integer("total_minutes").notNull().default(0),
    /** Total billable minutes */
    billableMinutes: integer("billable_minutes").notNull().default(0),
    /** open | submitted | approved | rejected */
    status: text("status").notNull().default("open"),
    submittedAt: timestamp("submitted_at"),
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: timestamp("approved_at"),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("timesheet_user_period_idx").on(table.userId, table.period),
    index("timesheet_status_idx").on(table.status),
  ],
);

export const timesheetRelations = relations(timesheet, ({ one, many }) => ({
  user: one(user, {
    fields: [timesheet.userId],
    references: [user.id],
  }),
  approver: one(user, {
    fields: [timesheet.approvedBy],
    references: [user.id],
    relationName: "approver",
  }),
  entries: many(timeEntry),
}));

// ─── Active Timer ─────────────────────────────────────────────────────
export const activeTimer = pgTable(
  "active_timer",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" })
      .unique(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    description: text("description").notNull().default(""),
    /** Azure DevOps Work Item numeric ID */
    azureWorkItemId: integer("azure_work_item_id"),
    /** Azure DevOps Work Item title (cached) */
    azureWorkItemTitle: text("azure_work_item_title"),
    billable: boolean("billable").notNull().default(true),
    /** When the timer was started */
    startedAt: timestamp("started_at").notNull(),
    /** When the timer was paused (null if running) */
    pausedAt: timestamp("paused_at"),
    /** Accumulated milliseconds from previous pause/resume cycles */
    accumulatedMs: integer("accumulated_ms").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [uniqueIndex("active_timer_user_idx").on(table.userId)],
);

export const activeTimerRelations = relations(activeTimer, ({ one }) => ({
  user: one(user, {
    fields: [activeTimer.userId],
    references: [user.id],
  }),
  project: one(project, {
    fields: [activeTimer.projectId],
    references: [project.id],
  }),
}));

// ─── Time Suggestion Feedback ────────────────────────────────────────
export type TimeSuggestionAction = "accepted" | "edited" | "rejected";

export const timeSuggestionFeedback = pgTable(
  "time_suggestion_feedback",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Date in YYYY-MM-DD format */
    date: text("date").notNull(),
    suggestionFingerprint: text("suggestion_fingerprint").notNull(),
    /** accepted | edited | rejected */
    action: text("action").notNull(),
    /** Comma-separated field names changed by the user */
    editedFields: text("edited_fields"),
    /** JSON serialized source breakdown metadata */
    sourceBreakdown: text("source_breakdown"),
    score: integer("score"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("time_suggestion_feedback_user_date_idx").on(
      table.userId,
      table.date,
    ),
    index("time_suggestion_feedback_fingerprint_idx").on(
      table.suggestionFingerprint,
    ),
  ],
);

export const timeSuggestionFeedbackRelations = relations(
  timeSuggestionFeedback,
  ({ one }) => ({
    user: one(user, {
      fields: [timeSuggestionFeedback.userId],
      references: [user.id],
    }),
  }),
);

// ─── Suggestions ─────────────────────────────────────────────────────
export const suggestion = pgTable(
  "suggestion",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    /** pending | in_review | approved | rejected | implemented */
    status: text("status").notNull().default("pending"),
    /** Optional admin notes/response */
    adminNotes: text("admin_notes"),
    /** Admin who last updated the status */
    reviewedById: text("reviewed_by_id").references(() => user.id),
    reviewedAt: timestamp("reviewed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("suggestion_user_idx").on(table.userId),
    index("suggestion_status_idx").on(table.status),
    index("suggestion_created_at_idx").on(table.createdAt),
  ],
);

export const suggestionAttachment = pgTable(
  "suggestion_attachment",
  {
    id: text("id").primaryKey(),
    suggestionId: text("suggestion_id")
      .notNull()
      .references(() => suggestion.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    fileSize: integer("file_size").notNull(),
    contentType: text("content_type").notNull(),
    /** Base64 data URL */
    url: text("url").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("suggestion_attachment_suggestion_idx").on(table.suggestionId),
  ],
);

export const suggestionRelations = relations(suggestion, ({ one, many }) => ({
  user: one(user, {
    fields: [suggestion.userId],
    references: [user.id],
  }),
  reviewedBy: one(user, {
    fields: [suggestion.reviewedById],
    references: [user.id],
    relationName: "reviewer",
  }),
  attachments: many(suggestionAttachment),
}));

export const suggestionAttachmentRelations = relations(
  suggestionAttachment,
  ({ one }) => ({
    suggestion: one(suggestion, {
      fields: [suggestionAttachment.suggestionId],
      references: [suggestion.id],
    }),
  }),
);

// ─── App Release (Changelog) ──────────────────────────────────────────
export type AppReleaseStatus = "draft" | "published";

export const appRelease = pgTable(
  "app_release",
  {
    id: text("id").primaryKey(),
    versionTag: text("version_tag").notNull(),
    title: text("title").notNull(),
    /** Markdown-enabled release notes */
    description: text("description").notNull(),
    /** Optional demo video (Remotion composition id or external URL) */
    videoUrl: text("video_url"),
    /** draft | published */
    status: text("status").notNull().default("draft"),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    publishedAt: timestamp("published_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("app_release_status_idx").on(table.status),
    index("app_release_published_at_idx").on(table.publishedAt),
  ],
);

export const appReleaseRelations = relations(appRelease, ({ one }) => ({
  author: one(user, {
    fields: [appRelease.authorId],
    references: [user.id],
  }),
}));

// ─── Reminder Schedule ────────────────────────────────────────────────────────
export type ReminderCondition = "all" | "not_submitted";
export type ReminderTargetScope = "all" | "direct_reports";
export type ReminderTriggeredBy = "manual" | "schedule";

export const reminderSchedule = pgTable("reminder_schedule", {
  id: text("id").primaryKey(),
  createdById: text("created_by_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  daysOfWeek: integer("days_of_week").array().notNull(),
  hour: integer("hour").notNull().default(16),
  minute: integer("minute").notNull().default(0),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  /** "all" | "not_submitted" */
  condition: text("condition").notNull().default("not_submitted"),
  /** "all" | "direct_reports" */
  targetScope: text("target_scope").notNull().default("direct_reports"),
  lastTriggeredAt: timestamp("last_triggered_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const reminderLog = pgTable(
  "reminder_log",
  {
    id: text("id").primaryKey(),
    scheduleId: text("schedule_id").references(() => reminderSchedule.id, {
      onDelete: "set null",
    }),
    /** "manual" | "schedule" */
    triggeredBy: text("triggered_by").notNull(),
    triggeredById: text("triggered_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    personalNote: text("personal_note"),
    recipientCount: integer("recipient_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("reminder_log_schedule_idx").on(table.scheduleId),
    index("reminder_log_created_at_idx").on(table.createdAt),
  ],
);

export const reminderScheduleRelations = relations(
  reminderSchedule,
  ({ one, many }) => ({
    createdBy: one(user, {
      fields: [reminderSchedule.createdById],
      references: [user.id],
    }),
    logs: many(reminderLog),
  }),
);

export const reminderLogRelations = relations(reminderLog, ({ one }) => ({
  schedule: one(reminderSchedule, {
    fields: [reminderLog.scheduleId],
    references: [reminderSchedule.id],
  }),
  triggeredByUser: one(user, {
    fields: [reminderLog.triggeredById],
    references: [user.id],
  }),
}));

// ─── AI Operator action log ───────────────────────────────────────────────────
// Audit trail for every action the AI assistant proposed or executed on behalf
// of a user. Written by the client right after each step settles, so the user
// always has a reviewable (and where possible reversible) history.
export const operatorActionLog = pgTable(
  "operator_action_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Groups the steps that were confirmed together as one plan */
    planId: text("plan_id"),
    /** Zero-based position of this step inside its plan */
    stepIndex: integer("step_index").notNull().default(0),
    /** Action kind, e.g. "create_time_entry" | "notify_team" */
    kind: text("kind").notNull(),
    /** Short human-readable summary shown in the history list */
    summary: text("summary").notNull(),
    /** "executed" | "failed" | "skipped" | "undone" */
    status: text("status").notNull(),
    /** How it was authorized: "confirmed" | "auto" */
    authorization: text("authorization").notNull().default("confirmed"),
    /** Whether the command arrived by voice or typed text */
    inputMode: text("input_mode").notNull().default("text"),
    /** JSON snapshot of the executed action parameters */
    params: text("params"),
    /** Id of the row this action created, enabling undo */
    resultId: text("result_id"),
    errorMessage: text("error_message"),
    undoneAt: timestamp("undone_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("operator_log_user_idx").on(table.userId),
    index("operator_log_plan_idx").on(table.planId),
    index("operator_log_created_at_idx").on(table.createdAt),
  ],
);

export const operatorActionLogRelations = relations(
  operatorActionLog,
  ({ one }) => ({
    user: one(user, {
      fields: [operatorActionLog.userId],
      references: [user.id],
    }),
  }),
);

// ─── Weekly AI digest ─────────────────────────────────────────────────────────
// One row per user/period/audience. The unique index is what makes the cron
// idempotent: re-running it in the same ISO week cannot send a second e-mail.
// The rendered narrative and stats snapshot are kept so the in-app view shows
// exactly what was mailed.
export const digestLog = pgTable(
  "digest_log",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** ISO week the digest covers, e.g. "2026-W32" */
    period: text("period").notNull(),
    /** "member" | "manager" */
    audience: text("audience").notNull(),
    /** "sent" | "skipped" | "failed" */
    status: text("status").notNull(),
    /** Natural-language summary as delivered */
    narrative: text("narrative"),
    /** JSON snapshot of the computed statistics */
    stats: text("stats"),
    totalMinutes: integer("total_minutes").notNull().default(0),
    /** AI provider that wrote the narrative, or "deterministic" */
    provider: text("provider"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("digest_log_user_period_audience_unique").on(
      table.userId,
      table.period,
      table.audience,
    ),
    index("digest_log_created_at_idx").on(table.createdAt),
  ],
);

export const digestLogRelations = relations(digestLog, ({ one }) => ({
  user: one(user, {
    fields: [digestLog.userId],
    references: [user.id],
  }),
}));

// ─── Webhook Subscriptions ────────────────────────────────────────────────────
// Stores outgoing webhook subscriptions for the public integration API (v1).
// The 'secret' column holds an AES-256-GCM encrypted value (see lib/encryption.ts).
export const webhookSubscription = pgTable(
  "webhook_subscription",
  {
    id: text("id").primaryKey(),
    /** Client ID (appid/azp) of the subscriber app from the Entra token */
    subscriberAppId: text("subscriber_app_id").notNull(),
    /** Delivery URL — must be HTTPS in production */
    url: text("url").notNull(),
    /** AES-256-GCM encrypted shared secret used to sign deliveries */
    secret: text("secret").notNull(),
    /** Array of event names this subscription listens to, e.g. ['ping', 'timesheet.approved'] */
    events: text("events").array().notNull().default([]),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("webhook_subscription_app_idx").on(table.subscriberAppId),
    index("webhook_subscription_active_idx").on(table.active),
  ],
);

export const webhookSubscriptionRelations = relations(
  webhookSubscription,
  ({ many }) => ({
    deliveries: many(webhookDelivery),
  }),
);

// ─── Webhook Deliveries ───────────────────────────────────────────────────────
// Audit log and retry queue for every webhook dispatch attempt.
export type WebhookDeliveryStatus = "pending" | "delivered" | "failed";

export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: text("id").primaryKey(),
    // Nullable for ad-hoc test dispatches that are not tied to a registered subscription
    subscriptionId: text("subscription_id").references(
      () => webhookSubscription.id,
      {
        onDelete: "cascade",
      },
    ),
    /** The logical event name that triggered this delivery */
    event: text("event").notNull(),
    /** JSON-serialized event payload */
    payload: text("payload").notNull(),
    /** pending | delivered | failed */
    status: text("status").notNull().default("pending"),
    /** Number of delivery attempts made so far */
    attempts: integer("attempts").notNull().default(0),
    /** HTTP status code returned by the subscriber (null if network error) */
    responseStatus: integer("response_status"),
    /** Last error message or response body on failure */
    lastError: text("last_error"),
    /** When to retry next (null means no retry scheduled or already delivered) */
    nextRetryAt: timestamp("next_retry_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("webhook_delivery_subscription_idx").on(table.subscriptionId),
    index("webhook_delivery_status_retry_idx").on(
      table.status,
      table.nextRetryAt,
    ),
  ],
);

export const webhookDeliveryRelations = relations(
  webhookDelivery,
  ({ one }) => ({
    subscription: one(webhookSubscription, {
      fields: [webhookDelivery.subscriptionId],
      references: [webhookSubscription.id],
    }),
  }),
);

// ─── System Setting ──────────────────────────────────────────────────────────
// Stores encrypted key-value settings for system configurations (e.g. SMTP / email config).
export const systemSetting = pgTable("system_setting", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedById: text("updated_by_id").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const systemSettingRelations = relations(systemSetting, ({ one }) => ({
  updatedBy: one(user, {
    fields: [systemSetting.updatedById],
    references: [user.id],
  }),
}));

// ─── Gamification, Culture & Wellbeing ────────────────────────────────
/** Rarity ladder shared by every tiered achievement. */
export type AchievementTier = "bronze" | "silver" | "gold" | "platinum";

/** Every entry written to the gamification ledger. */
export type GamificationEventKind =
  | "week_submitted"
  | "week_approved"
  | "achievement_unlocked"
  | "streak_extended"
  | "streak_reset";

/**
 * Per-user gamification state.
 *
 * Counters are denormalized on purpose: achievement progress is read on every
 * page load, and recomputing it from `time_entry` each time would mean a
 * multi-week scan per request.
 */
export const userGamification = pgTable("user_gamification", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  xp: integer("xp").notNull().default(0),
  /** Consecutive ISO weeks closed without skipping one. */
  currentStreak: integer("current_streak").notNull().default(0),
  bestStreak: integer("best_streak").notNull().default(0),
  /** Last ISO week credited, e.g. "2026-W33". Guards double awarding. */
  lastSubmittedPeriod: text("last_submitted_period"),
  lastSubmittedAt: timestamp("last_submitted_at"),
  submittedWeeks: integer("submitted_weeks").notNull().default(0),
  onTimeWeeks: integer("on_time_weeks").notNull().default(0),
  consistentWeeks: integer("consistent_weeks").notNull().default(0),
  balancedWeeks: integer("balanced_weeks").notNull().default(0),
  detailedWeeks: integer("detailed_weeks").notNull().default(0),
  approvedWeeks: integer("approved_weeks").notNull().default(0),
  /** Show this person on the team mural and on the opt-in ranking. */
  publicProfile: boolean("public_profile").notNull().default(true),
  /** Confetti and the celebration overlay after closing a week. */
  celebrationsEnabled: boolean("celebrations_enabled").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const userGamificationRelations = relations(
  userGamification,
  ({ one }) => ({
    user: one(user, {
      fields: [userGamification.userId],
      references: [user.id],
    }),
  }),
);

export const userAchievement = pgTable(
  "user_achievement",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Key from the achievement catalogue, e.g. "streak". */
    achievementKey: text("achievement_key").notNull(),
    /** bronze | silver | gold | platinum */
    tier: text("tier").notNull(),
    /** ISO week the tier was unlocked in, when applicable. */
    period: text("period"),
    unlockedAt: timestamp("unlocked_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_achievement_unique_idx").on(
      table.userId,
      table.achievementKey,
      table.tier,
    ),
    index("user_achievement_user_idx").on(table.userId, table.unlockedAt),
  ],
);

export const userAchievementRelations = relations(
  userAchievement,
  ({ one }) => ({
    user: one(user, {
      fields: [userAchievement.userId],
      references: [user.id],
    }),
  }),
);

/** Append-only ledger. Every XP change is traceable back to one event. */
export const gamificationEvent = pgTable(
  "gamification_event",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    xpDelta: integer("xp_delta").notNull().default(0),
    period: text("period"),
    /** Human-readable summary rendered in the activity timeline. */
    label: text("label").notNull(),
    /** JSON payload with the reason breakdown. */
    metadata: text("metadata"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("gamification_event_user_created_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("gamification_event_period_idx").on(table.period),
  ],
);

export const gamificationEventRelations = relations(
  gamificationEvent,
  ({ one }) => ({
    user: one(user, {
      fields: [gamificationEvent.userId],
      references: [user.id],
    }),
  }),
);

// ─── Personal Access Tokens (MCP / API) ───────────────────────────────
/** Where a token was minted from — drives the icon and copy in the UI. */
export type ApiTokenClient = "mcp" | "cli" | "extension" | "ci" | "other";

/**
 * Long-lived, user-scoped bearer tokens used by the MCP server, the CLI and
 * any other agent that acts on the user's behalf.
 *
 * Only the SHA-256 hash is persisted — the plaintext is shown exactly once,
 * right after creation. `prefix` and `last4` exist purely so the UI can render
 * a recognisable stub (`opt_tok_a1b2…9f3c`) without ever storing the secret.
 */
export const apiToken = pgTable(
  "api_token",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Human label chosen by the user, e.g. "Cursor — notebook" */
    name: text("name").notNull(),
    /** SHA-256 hex digest of the plaintext token */
    tokenHash: text("token_hash").notNull().unique(),
    /** Non-secret leading segment, e.g. "opt_tok_a1b2c3d4" */
    prefix: text("prefix").notNull(),
    /** Last 4 characters, for visual confirmation only */
    last4: text("last4").notNull(),
    /** JSON array of ApiTokenScope */
    scopes: text("scopes").notNull().default('["time:read"]'),
    /** mcp | cli | extension | ci | other */
    client: text("client").notNull().default("mcp"),
    lastUsedAt: timestamp("last_used_at"),
    /** Short description of the most recent caller (user agent), for auditing */
    lastUsedFrom: text("last_used_from"),
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("api_token_user_idx").on(table.userId),
    index("api_token_hash_idx").on(table.tokenHash),
  ],
);

export const apiTokenRelations = relations(apiToken, ({ one }) => ({
  user: one(user, {
    fields: [apiToken.userId],
    references: [user.id],
  }),
}));

/**
 * Replay ledger for agent writes that must not run twice.
 *
 * A desktop assistant retries on flaky networks, so the client mints a UUID per
 * logical operation and sends it as `idempotencyKey`. The row remembers what
 * that key produced: the same key with the same input replays the stored
 * response, the same key with different input is a client bug and is refused.
 * Rows expire after 24 hours and are swept lazily by the next write.
 */
export const apiIdempotencyKey = pgTable(
  "api_idempotency_key",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Operation the key belongs to, e.g. "apply_suggestions". */
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    /** SHA-256 of the canonicalised input, to detect key reuse with new input. */
    requestHash: text("request_hash").notNull(),
    /** JSON serialised response replayed on a repeat call. */
    response: text("response").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("api_idempotency_key_user_scope_key_idx").on(
      table.userId,
      table.scope,
      table.key,
    ),
    index("api_idempotency_key_expires_idx").on(table.expiresAt),
  ],
);

// ─── HQ: Capacity Allocations (FTE forecasting) ───────────────────────
/**
 * Planned minutes of one person on one project for one future ISO week.
 *
 * This is the write model behind the Workload Matrix drag-and-drop planner:
 * past weeks come from `time_entry` aggregation, future weeks come from here.
 */
export const allocation = pgTable(
  "allocation",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /** ISO week the allocation targets, e.g. "2026-W35" */
    week: text("week").notNull(),
    /** Planned minutes for the week (raw capacity share, not logged time) */
    plannedMinutes: integer("planned_minutes").notNull(),
    /** Optional planning note shown in the matrix cell tooltip */
    note: text("note"),
    createdById: text("created_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("allocation_user_project_week_unique").on(
      table.userId,
      table.projectId,
      table.week,
    ),
    index("allocation_week_idx").on(table.week),
    index("allocation_user_week_idx").on(table.userId, table.week),
    index("allocation_project_idx").on(table.projectId),
  ],
);

export const allocationRelations = relations(allocation, ({ one }) => ({
  user: one(user, {
    fields: [allocation.userId],
    references: [user.id],
  }),
  project: one(project, {
    fields: [allocation.projectId],
    references: [project.id],
  }),
  createdBy: one(user, {
    fields: [allocation.createdById],
    references: [user.id],
    relationName: "allocationAuthor",
  }),
}));

// ─── Client Portal Links ──────────────────────────────────────────────
/**
 * Shareable, read-only project portals for clients ("Live Client Portal").
 *
 * The URL token is the capability; an optional password (scrypt hash, format
 * "salt:hash" in hex) and expiry narrow it further. Visibility toggles control
 * how much the client sees — the API only ever serves the sanitized snapshot.
 */
export const portalLink = pgTable(
  "portal_link",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /** URL-safe capability token (never reissued; revoke and create a new one) */
    token: text("token").notNull().unique(),
    /** Human label, e.g. "Diretoria ACME — acompanhamento mensal" */
    label: text("label").notNull(),
    /** scrypt hash as "saltHex:hashHex"; null means no password required */
    passwordHash: text("password_hash"),
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    /** Show budget consumption (hours consumed vs. contracted) */
    showBudget: boolean("show_budget").notNull().default(true),
    /** Show team member names (false renders anonymized initials) */
    showTeam: boolean("show_team").notNull().default(true),
    /** Show time-entry descriptions in the activity feed */
    showDescriptions: boolean("show_descriptions").notNull().default(false),
    /** Portal archetype: "hours" (T&M / Alocação) or "deliverables" (Escopo Fechado / Entregas) */
    portalType: text("portal_type").notNull().default("hours"),
    createdById: text("created_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    viewCount: integer("view_count").notNull().default(0),
    lastViewedAt: timestamp("last_viewed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("portal_link_token_idx").on(table.token),
    index("portal_link_project_idx").on(table.projectId),
    index("portal_link_created_by_idx").on(table.createdById),
  ],
);

export const portalLinkRelations = relations(portalLink, ({ one }) => ({
  project: one(project, {
    fields: [portalLink.projectId],
    references: [project.id],
  }),
  createdBy: one(user, {
    fields: [portalLink.createdById],
    references: [user.id],
  }),
}));

// ─── Teams Notification Log ───────────────────────────────────────────
/** Delivery kinds for Microsoft Teams automations. */
export type TeamsNotificationKind = "standup" | "evening";
export type TeamsNotificationStatus = "sent" | "skipped" | "failed";

/**
 * Idempotency ledger for Teams digests: the unique (kind, targetKey, dateKey)
 * index lets the evening digest reserve a delivery before sending.
 */
export const teamsNotificationLog = pgTable(
  "teams_notification_log",
  {
    id: text("id").primaryKey(),
    /** "standup" (channel digest) | "evening" (personal end-of-day nudge) */
    kind: text("kind").notNull(),
    /** "channel" for the squad digest, or the target user id */
    targetKey: text("target_key").notNull(),
    /** Local calendar day the notification covers, YYYY-MM-DD */
    dateKey: text("date_key").notNull(),
    /** "sending" | "sent" | "skipped" | "failed" */
    status: text("status").notNull(),
    /** Delivery channel used: "teams" | "email" | "none" */
    channel: text("channel"),
    detail: text("detail"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("teams_notification_unique_idx").on(
      table.kind,
      table.targetKey,
      table.dateKey,
    ),
    index("teams_notification_created_idx").on(table.createdAt),
  ],
);

// ─── Teams Bot ────────────────────────────────────────────────────────
/**
 * Personal (1:1) conversation between the OptSolv Time bot and a user.
 *
 * Captured on install or on the first message, it is what lets the bot write
 * to someone proactively — a private answer to a question asked in a group,
 * or a confirmation of something logged from a message extension.
 */
export const teamsBotConversation = pgTable(
  "teams_bot_conversation",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Entra object id (oid) of the user, stable across apps in the tenant. */
    aadObjectId: text("aad_object_id").notNull(),
    /** Bot-scoped Teams user id ("29:…"), required to open a 1:1 chat. */
    botUserId: text("bot_user_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    /** Regional Bot Connector endpoint the conversation lives on. */
    serviceUrl: text("service_url").notNull(),
    tenantId: text("tenant_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("teams_bot_conversation_aad_idx").on(table.aadObjectId)],
);

/** Lifecycle of a time entry proposed by the bot. */
export type TeamsBotActionStatus = "pending" | "logged" | "undone";

/**
 * Idempotency ledger for bot cards: the proposal id travels inside the card,
 * so a double click — or Teams retrying the invoke — can never create the
 * same entry twice. It also remembers which entry to remove on "Desfazer".
 */
export const teamsBotAction = pgTable(
  "teams_bot_action",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    entryId: text("entry_id"),
    /** "pending" (being written) | "logged" | "undone" */
    status: text("status").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("teams_bot_action_user_idx").on(table.userId)],
);

// ─── Teams Meeting Nudges ─────────────────────────────────────────────
/** "sent" → card delivered; then "logged", "dismissed", "muted" or "failed". */
export type TeamsMeetingNudgeStatus =
  | "sent"
  | "logged"
  | "dismissed"
  | "muted"
  | "retryable"
  | "failed";

/**
 * One row per meeting the bot asked about. The unique (user, meeting) pair is
 * the guarantee that overlapping cron runs never ask twice; rows keyed
 * `series:<id>` with status "muted" silence a whole recurring series.
 */
export const teamsMeetingNudge = pgTable(
  "teams_meeting_nudge",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Graph event id of the occurrence, or `series:<seriesId>`. */
    meetingId: text("meeting_id").notNull(),
    /** Local day of the meeting, YYYY-MM-DD — drives the daily cap. */
    meetingDate: text("meeting_date").notNull(),
    /** Proposal id carried by the card, shared with teams_bot_action. */
    proposalId: text("proposal_id").notNull(),
    status: text("status").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("teams_meeting_nudge_user_meeting_idx").on(
      table.userId,
      table.meetingId,
    ),
    uniqueIndex("teams_meeting_nudge_proposal_idx").on(table.proposalId),
    index("teams_meeting_nudge_user_date_idx").on(
      table.userId,
      table.meetingDate,
    ),
  ],
);

// ─── Graph meeting-call subscriptions ─────────────────────────────────
/**
 * One Microsoft Graph subscription per Teams meeting (Graph allows one per
 * app per meeting), keyed by a hash of the join URL. Notifications carry the
 * subscription id; `clientState` is the shared secret that proves they came
 * from the subscription we created.
 */
export const graphMeetingSubscription = pgTable(
  "graph_meeting_subscription",
  {
    /** Graph subscription id. */
    id: text("id").primaryKey(),
    /** sha256 of the meeting join URL — the URL itself stays out of the DB. */
    joinUrlHash: text("join_url_hash").notNull(),
    clientState: text("client_state").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("graph_meeting_subscription_join_idx").on(table.joinUrlHash),
  ],
);

/** "watching" → waiting for the person to leave; "nudged"/"closed" → done. */
export type TeamsMeetingWatchStatus = "watching" | "nudged" | "closed";

/**
 * A person × meeting pair the bot is watching for "left the call". Presence
 * is accumulated from roster events, so the card carries the time the person
 * actually spent in the call, rejoins included.
 */
export const teamsMeetingWatch = pgTable(
  "teams_meeting_watch",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinUrlHash: text("join_url_hash").notNull(),
    /** Calendar event id in this person's mailbox — the nudge ledger key. */
    eventId: text("event_id").notNull(),
    /** Entra oid, the identity roster events report. */
    aadObjectId: text("aad_object_id").notNull(),
    title: text("title").notNull(),
    subject: text("subject").notNull(),
    seriesId: text("series_id"),
    startIso: text("start_iso").notNull(),
    endIso: text("end_iso").notNull(),
    /** Set while the person is in the call. */
    joinedAt: timestamp("joined_at"),
    presenceMs: integer("presence_ms").notNull().default(0),
    status: text("status").notNull().default("watching"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("teams_meeting_watch_user_event_idx").on(
      table.userId,
      table.eventId,
    ),
    index("teams_meeting_watch_join_idx").on(table.joinUrlHash),
  ],
);

// ─── Onboarding ───────────────────────────────────────────────────────
export type OnboardingStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "skipped";

/**
 * Per-user onboarding progress: guided tours already watched, first-steps
 * checklist items ticked off manually and the state of the welcome modal.
 *
 * Progress is stored server-side (not in localStorage) so the experience
 * follows the person across devices — someone who finished the tour on the
 * desktop should not get it again on a phone.
 *
 * `contentVersion` snapshots the onboarding content revision the user went
 * through. Bumping `ONBOARDING_CONTENT_VERSION` re-offers the welcome flow to
 * everyone after a major product change, without wiping their history.
 */
export const userOnboarding = pgTable("user_onboarding", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** pending | in_progress | completed | skipped */
  status: text("status").notNull().default("pending"),
  /** JSON array of tour ids the user played to the end. */
  completedTours: text("completed_tours").notNull().default("[]"),
  /** JSON array of checklist task ids the user ticked off by hand. */
  completedTasks: text("completed_tasks").notNull().default("[]"),
  /** JSON array of dismissed inline hints, so a closed hint stays closed. */
  dismissedHints: text("dismissed_hints").notNull().default("[]"),
  /** Whether the first-run welcome modal was already answered. */
  welcomeSeen: boolean("welcome_seen").notNull().default(false),
  /** Content revision the user was onboarded against. */
  contentVersion: integer("content_version").notNull().default(0),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const userOnboardingRelations = relations(userOnboarding, ({ one }) => ({
  user: one(user, {
    fields: [userOnboarding.userId],
    references: [user.id],
  }),
}));

// ─── Company Holidays (BrasilAPI + Vila Velha/ES + Bridges) ──────────
export type HolidayScope = "national" | "state" | "municipal" | "bridge";
export type HolidaySource = "brasilapi" | "local_rule" | "manual";

/**
 * Corporate holiday calendar: national holidays synced from BrasilAPI, state/municipal
 * holidays for Vila Velha - ES, and company bridge days ("emendas"/"recessos").
 *
 * `isActive` lets admins toggle an optional holiday or bridge day without losing
 * the entry on the next annual sync.
 */
export const companyHoliday = pgTable(
  "company_holiday",
  {
    id: text("id").primaryKey(),
    /** Calendar day in YYYY-MM-DD format */
    date: text("date").notNull(),
    /** Official or internal holiday name, e.g. "Finados" */
    name: text("name").notNull(),
    /** national | state | municipal | bridge */
    scope: text("scope").notNull().default("national"),
    /** State UF when applicable, e.g. "ES" */
    stateCode: text("state_code"),
    /** Municipality name when applicable, e.g. "Vila Velha" */
    cityName: text("city_name"),
    /** brasilapi | local_rule | manual */
    source: text("source").notNull().default("manual"),
    /** When true, day target is 0h and reminders/bots skip the day */
    isActive: boolean("is_active").notNull().default(true),
    createdById: text("created_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("company_holiday_date_unique").on(table.date),
    index("company_holiday_active_date_idx").on(table.isActive, table.date),
  ],
);

export const companyHolidayRelations = relations(companyHoliday, ({ one }) => ({
  createdBy: one(user, {
    fields: [companyHoliday.createdById],
    references: [user.id],
  }),
}));

// ─── TimeBot Conversation Threads ─────────────────────────────────────
/**
 * Per-user AI assistant conversation threads.
 *
 * Synced between the client and PostgreSQL so a user can continue the same
 * conversation across desktops, laptops, and mobile devices, while keeping a
 * fast localStorage cache for instant hydration and offline resilience.
 *
 * `executedKeys` tracks action/plan keys already executed within this user's
 * assistant sessions so historical confirmation cards never re-fire on a new
 * device when autopilot/smart mode is enabled.
 */
export const timebotThread = pgTable(
  "timebot_thread",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Nova conversa"),
    /** JSON-serialized array of TimeBotMessage (bounded to MAX_PERSISTED_MESSAGES) */
    messages: text("messages").notNull().default("[]"),
    /** Marks the most recently selected thread for this user */
    isActive: boolean("is_active").notNull().default(false),
    /** JSON-serialized array of executed operator action/plan keys */
    executedKeys: text("executed_keys").notNull().default("[]"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("timebot_thread_user_updated_idx").on(table.userId, table.updatedAt),
  ],
);

export const timebotThreadRelations = relations(timebotThread, ({ one }) => ({
  user: one(user, {
    fields: [timebotThread.userId],
    references: [user.id],
  }),
}));
