/**
 * TimeBot — Core agent contracts shared between providers, tools, API routes
 * and the chat UI.
 */

import type { AppRole } from "@/lib/access-control";
import type { ChatAttachmentPayload } from "@/lib/ai/attachments";
import type { GenerativeUiSpec } from "@/lib/ai/generative-ui/catalog";
import type { UiCommandId } from "@/lib/ai/operator/ui-commands";
import type {
  ReconstructConfidence,
  ReconstructSourceKind,
} from "@/types/reconstruct";

export type ProviderName = "foundry" | "local_fallback";

/** JSON-Schema (draft-07 subset) used to declare tool parameters. */
export interface JsonSchemaProperty {
  type: "string" | "number" | "integer" | "boolean" | "array" | "object";
  description?: string;
  enum?: string[];
  items?: JsonSchemaProperty;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
}

export interface JsonSchemaObject {
  type: "object";
  properties: Record<string, JsonSchemaProperty>;
  required?: string[];
}

/** Public description of a tool as sent to the model. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: JsonSchemaObject;
}

/** A tool invocation requested by the model. */
export interface ToolCall {
  id: string;
  name: string;
  /** Raw arguments object as produced by the model (unvalidated). */
  args: Record<string, unknown>;
}

/** Result of executing a tool, fed back into the model. */
export interface ToolCallResult {
  id: string;
  name: string;
  ok: boolean;
  /** Compact payload serialized into the model conversation. */
  data: unknown;
  /** Human-readable label shown in the UI transcript. */
  label: string;
}

// ─── Conversation turns (provider-agnostic) ──────────────────────────

export interface AgentTurn {
  role: "user" | "assistant" | "tool";
  content?: string;
  /** Multimodal attachments supplied on the current user turn (images/files). */
  attachments?: ChatAttachmentPayload[];
  /** Present on assistant turns that requested tools. */
  toolCalls?: ToolCall[];
  /** Ephemeral Responses output replayed with tool results; never stored in chat history. */
  providerOutput?: Record<string, unknown>[];
  /** Present on tool turns. */
  toolCallId?: string;
  toolName?: string;
  toolResult?: unknown;
}

// ─── Structured UI payloads emitted by tools ─────────────────────────

export interface SummaryProjectSlice {
  projectId: string;
  name: string;
  code: string;
  color: string;
  minutes: number;
  percentage: number;
}

export interface SummaryDaySlice {
  date: string;
  weekday: string;
  minutes: number;
  isWeekend: boolean;
}

export interface WorkSummaryCard {
  kind: "work_summary";
  title: string;
  periodLabel: string;
  from: string;
  to: string;
  totalMinutes: number;
  billableMinutes: number;
  targetMinutes: number | null;
  entryCount: number;
  projects: SummaryProjectSlice[];
  days: SummaryDaySlice[];
}

export interface TimesheetStatusCard {
  kind: "timesheet_status";
  period: string;
  periodLabel: string;
  status: "open" | "submitted" | "approved" | "rejected";
  totalMinutes: number;
  targetMinutes: number;
  from: string;
  to: string;
  rejectionReason: string | null;
  incompleteDays: Array<{ date: string; weekday: string; minutes: number }>;
  canSubmit: boolean;
}

export interface EntriesListCard {
  kind: "entries_list";
  title: string;
  entries: Array<{
    id: string;
    date: string;
    description: string;
    minutes: number;
    projectName: string;
    projectColor: string;
    billable: boolean;
    azureWorkItemId: number | null;
    locked: boolean;
  }>;
}

export interface ApprovalsCard {
  kind: "approvals";
  items: Array<{
    id: string;
    userName: string;
    period: string;
    totalMinutes: number;
    submittedAt: string | null;
  }>;
}

export interface TeamOverviewCard {
  kind: "team_overview";
  periodLabel: string;
  from: string;
  to: string;
  members: Array<{
    userId: string;
    name: string;
    minutes: number;
    targetMinutes: number;
    timesheetStatus: string;
  }>;
}

export interface TimerCard {
  kind: "timer";
  running: boolean;
  projectName: string | null;
  projectColor: string | null;
  description: string | null;
  elapsedMinutes: number;
  paused: boolean;
}

export interface ProjectsCard {
  kind: "projects";
  projects: Array<{
    id: string;
    name: string;
    code: string;
    color: string;
    isMember: boolean;
    minutesLast30Days: number;
  }>;
}

export interface WorkItemsCard {
  kind: "work_items";
  query: string;
  items: Array<{
    id: number;
    title: string;
    type: string;
    state: string;
    url: string | null;
  }>;
}

export interface GenerativeUiCard {
  kind: "generative_ui";
  spec: GenerativeUiSpec;
}

export interface OptionListItem {
  id: string;
  label: string;
  description?: string;
  meta?: string;
}

export interface DayPlanActionItem {
  id: string;
  projectId: string | null;
  projectName: string;
  projectColor: string | null;
  description: string;
  minutes: number;
  estimatedMinutes: number;
  startsAt: string | null;
  billable: boolean;
  azureWorkItemId: number | null;
  azureWorkItemTitle: string | null;
  source: ReconstructSourceKind;
  sourceId?: string;
  confidence: ReconstructConfidence;
  evidence: string;
}

export interface SmartSuggestionsSources {
  calendar: boolean;
  calls: boolean;
  documents: boolean;
  azureDevops: boolean;
  commits: boolean;
  patterns: boolean;
}

export interface SmartSuggestionsCard {
  kind: "smart_suggestions";
  date: string;
  weekday: string;
  targetMinutes: number;
  existingMinutes: number;
  gapMinutes: number;
  planMinutes: number;
  wasScaledDown: boolean;
  items: DayPlanActionItem[];
  warnings: string[];
  sources: SmartSuggestionsSources;
}

export interface OptionListCard {
  kind: "option_list";
  id: string;
  prompt: string;
  description?: string;
  selectionMode: "single" | "multiple";
  allowCustom?: boolean;
  options: OptionListItem[];
}

export type AssistantCard =
  | WorkSummaryCard
  | TimesheetStatusCard
  | EntriesListCard
  | ApprovalsCard
  | TeamOverviewCard
  | TimerCard
  | ProjectsCard
  | WorkItemsCard
  | GenerativeUiCard
  | SmartSuggestionsCard
  | OptionListCard;

// ─── Write actions (human-in-the-loop confirmation) ──────────────────

export interface CreateTimeEntryAction {
  kind: "create_time_entry";
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  description: string;
  date: string;
  durationMinutes: number;
  billable: boolean;
  azureWorkItemId: number | null;
  azureWorkItemTitle: string | null;
  /** Warning shown in the card (e.g. locked timesheet, missing project). */
  warning: string | null;
}

export interface ApplyDayPlanAction {
  kind: "apply_day_plan";
  /** Unique per proposal so distinct plans in later turns can execute independently. */
  id: string;
  date: string;
  weekday: string;
  targetMinutes: number;
  existingMinutes: number;
  gapMinutes: number;
  planMinutes: number;
  wasScaledDown: boolean;
  items: DayPlanActionItem[];
  /**
   * True when safety gates demand explicit confirmation even in autopilot mode
   * (unresolved project, unrecognized project fallback, holiday, or pattern-only).
   */
  requiresConfirmation: boolean;
  warnings: string[];
  /** Primary warning surfaced inline on the confirmation card. */
  warning: string | null;
  sources: SmartSuggestionsSources;
}

export interface StartTimerAction {
  kind: "start_timer";
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  description: string;
  billable: boolean;
  azureWorkItemId: number | null;
  azureWorkItemTitle: string | null;
  warning: string | null;
}

export interface StopTimerAction {
  kind: "stop_timer";
  projectName: string | null;
  description: string | null;
  elapsedMinutes: number;
}

export interface SubmitTimesheetAction {
  kind: "submit_timesheet";
  period: string;
  periodLabel: string;
  totalMinutes: number;
  entryCount: number;
  warning: string | null;
}

export interface UpdateTimeEntryAction {
  kind: "update_time_entry";
  entryId: string;
  projectName: string | null;
  projectColor: string | null;
  date: string;
  /** Values currently stored, shown as the "before" side of the diff. */
  current: {
    description: string;
    durationMinutes: number;
    billable: boolean;
  };
  /** Values the assistant proposes, shown as the "after" side. */
  next: {
    description: string;
    durationMinutes: number;
    billable: boolean;
  };
  warning: string | null;
}

export interface DeleteTimeEntryAction {
  kind: "delete_time_entry";
  entryId: string;
  projectName: string | null;
  projectColor: string | null;
  description: string;
  date: string;
  durationMinutes: number;
  warning: string | null;
}

export interface PauseTimerAction {
  kind: "pause_timer";
  projectName: string | null;
  description: string | null;
  elapsedMinutes: number;
}

export interface ResumeTimerAction {
  kind: "resume_timer";
  projectName: string | null;
  description: string | null;
  elapsedMinutes: number;
}

export interface ApproveTimesheetAction {
  kind: "approve_timesheet";
  timesheetId: string;
  userName: string;
  period: string;
  periodLabel: string;
  totalMinutes: number;
  warning: string | null;
}

export interface RejectTimesheetAction {
  kind: "reject_timesheet";
  timesheetId: string;
  userName: string;
  period: string;
  periodLabel: string;
  totalMinutes: number;
  reason: string;
  warning: string | null;
}

export type ReportFormat = "pdf" | "xlsx";
export type ReportKind = "summary" | "detailed";
export type ReportScope = "me" | "project" | "team";

export interface ExportReportAction {
  kind: "export_report";
  format: ReportFormat;
  reportKind: ReportKind;
  scope: ReportScope;
  projectId: string | null;
  projectName: string | null;
  from: string;
  to: string;
  periodLabel: string;
  title: string;
  /** Row count previewed server-side so the card can warn about empty ranges. */
  entryCount: number;
  totalMinutes: number;
  warning: string | null;
}

export type NotifyAudience = "project_members" | "direct_reports" | "custom";

export interface NotifyTeamAction {
  kind: "notify_team";
  audience: NotifyAudience;
  projectId: string | null;
  projectName: string | null;
  recipients: Array<{ id: string; name: string; email: string }>;
  subject: string;
  message: string;
  /** Extra factual lines rendered as a highlight block in the email. */
  contextLines: string[];
  warning: string | null;
}

export interface NavigateAction {
  kind: "navigate";
  /**
   * Unique per proposal. Interface actions repeat verbatim ("abre os
   * projetos" twice), and the executed-store keys off the action's contents —
   * without an id the second request would be treated as already done.
   */
  id: string;
  path: string;
  label: string;
  /** Why this screen answers the request — shown under the button. */
  detail: string | null;
}

/**
 * A command aimed at the interface itself (focus mode, quick-entry dialog,
 * theme) rather than at the data. See `@/lib/ai/operator/ui-commands`.
 */
export interface UiCommandAction {
  kind: "ui_command";
  /** Unique per proposal — see `NavigateAction.id`. */
  id: string;
  command: UiCommandId;
  label: string;
  detail: string | null;
  /** Prefill handed to the dialog the command opens, when it takes one. */
  payload: UiCommandPayload | null;
}

/** Fields the quick-entry dialog accepts as a prefill. */
export interface UiCommandPayload {
  projectId?: string;
  projectName?: string;
  description?: string;
  date?: string;
  durationMinutes?: number;
  billable?: boolean;
}

// ─── Multi-step plans ────────────────────────────────────────────────

export interface OperatorPlanStep {
  /** Stable id used as the React key and in the audit log. */
  id: string;
  index: number;
  title: string;
  detail: string | null;
  action: OperatorStepAction;
}

/**
 * Wraps two or more actions proposed in the same turn so the user confirms
 * once and the steps run in order — e.g. "log 3h and submit my timesheet".
 */
export interface OperatorPlanAction {
  kind: "operator_plan";
  planId: string;
  title: string;
  steps: OperatorPlanStep[];
}

export type AssistantAction =
  | CreateTimeEntryAction
  | ApplyDayPlanAction
  | StartTimerAction
  | StopTimerAction
  | SubmitTimesheetAction
  | UpdateTimeEntryAction
  | DeleteTimeEntryAction
  | PauseTimerAction
  | ResumeTimerAction
  | ApproveTimesheetAction
  | RejectTimesheetAction
  | ExportReportAction
  | NotifyTeamAction
  | NavigateAction
  | UiCommandAction
  | OperatorPlanAction;

/** A single action, i.e. anything that can sit inside a plan step. */
export type OperatorStepAction = Exclude<AssistantAction, OperatorPlanAction>;

/**
 * Actions that only move the user around the app. They touch no data, so they
 * never join a multi-step plan — but they still obey the operator permissions.
 */
export type UiAction = NavigateAction | UiCommandAction;
export type UiActionKind = UiAction["kind"];

/** Actions that change state and therefore require explicit confirmation. */
export type ConfirmableAction = Exclude<
  AssistantAction,
  UiAction | OperatorPlanAction
>;

/** Discriminator values of every confirmable action. */
export type ConfirmableActionKind = ConfirmableAction["kind"];

/** Every kind the operator permission model knows about. */
export type OperatorActionKind = ConfirmableActionKind | UiActionKind;

// ─── Streaming protocol (SSE) ────────────────────────────────────────

export type AgentEvent =
  | {
      type: "meta";
      provider: ProviderName;
      model: string;
      conversationId: string;
      messageId: string;
    }
  | { type: "text"; delta: string }
  | { type: "tool_start"; id: string; name: string; label: string }
  | {
      type: "tool_end";
      id: string;
      name: string;
      label: string;
      ok: boolean;
    }
  | { type: "card"; card: AssistantCard }
  | { type: "action"; action: AssistantAction }
  | { type: "suggestions"; items: string[] }
  | { type: "error"; message: string; retryable: boolean }
  | { type: "done" };

// ─── Runtime context handed to every tool ────────────────────────────

export interface AgentUserContext {
  userId: string;
  name: string;
  email: string;
  role: AppRole;
  /** Weekly capacity in hours (schema stores hours, default 40). */
  weeklyCapacityHours: number;
  /** IANA timezone reported by the client, defaults to America/Sao_Paulo. */
  timeZone: string;
  /** Today in the user's timezone (YYYY-MM-DD). */
  today: string;
  /** Current dashboard route the user is looking at. */
  activePath?: string;
  /** Currently selected date in `/dashboard/time`, when viewing that page. */
  selectedDate?: string;
}
