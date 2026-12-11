/**
 * End-to-end offline regression checks for TimeBot smart-suggestions tools,
 * natural PT-BR date resolution, operator autonomy/plans, and navigation catalog.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as dateResolve from "@/lib/ai/date-resolve";
import * as duration from "@/lib/ai/duration";
import { NAVIGATION_TARGETS } from "@/lib/ai/operator/navigation";
import { buildOperatorPlan } from "@/lib/ai/operator/plan";
import { OPERATOR_ACTIONS, resolvePermission } from "@/lib/ai/operator/policy";
import { DEFAULT_OPERATOR_SETTINGS } from "@/lib/ai/operator/types";
import * as periods from "@/lib/ai/periods";
import * as projectMatch from "@/lib/ai/project-match";
import {
  renderAutonomyForPrompt,
  TIMEBOT_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import { resolveProviderChain } from "@/lib/ai/providers";
import type { AgentTool, ToolContext } from "@/lib/ai/tools/types";
import { toToolSpec } from "@/lib/ai/tools/types";
import type {
  AgentEvent,
  ApplyDayPlanAction,
  AssistantCard,
  OperatorStepAction,
} from "@/lib/ai/types";
import {
  type BuildDayPlanInput,
  buildDeterministicDayPlan,
  MIN_GAP_MINUTES,
} from "@/lib/time-assistant/reconstruct";
import * as utils from "@/lib/utils";
import { undoOperatorLogSchema } from "@/lib/validations/operator.schema";
import type { DayPlan } from "@/types/reconstruct";

const requireDependency = createRequire(resolve("package.json"));

function loadModule<T>(path: string, mocks: Record<string, unknown>): T {
  const exports = {};
  const source = ts.transpileModule(readFileSync(resolve(path), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  runInNewContext(source, {
    exports,
    require: (name: string): unknown => {
      if (name in mocks) return mocks[name];
      if (name.startsWith("@/") || name.startsWith("./")) {
        throw new Error(`Unmocked application dependency: ${name}`);
      }
      return requireDependency(name);
    },
    Response,
    console,
  });
  return exports as T;
}

class FakeDayPlanRejectedError extends Error {
  readonly reason: "future_date" | "period_locked";
  constructor(reason: "future_date" | "period_locked", message: string) {
    super(message);
    this.reason = reason;
  }
}

interface FakeProject {
  id: string;
  name: string;
  code: string;
  color: string;
  isMember: boolean;
  billable: boolean;
}

const SICOOB: FakeProject = {
  id: "sicoob-1",
  name: "SICOOB - Gestão de Projetos Sociais",
  code: "SICOOB-GEST-O-B4FB82",
  color: "#10b981",
  isMember: true,
  billable: true,
};

const OPT_WEB: FakeProject = {
  id: "opt-web",
  name: "OptSolv Web",
  code: "OPT-WEB",
  color: "#f97316",
  isMember: true,
  billable: true,
};

const TODAY = "2026-12-11"; // sexta-feira
const TUESDAY = "2026-12-08"; // terça-feira desta semana
const LOCKED_DATE = "2026-12-01";

// ─── 1. Natural PT-BR date resolution ────────────────────────────────

assert.equal(dateResolve.parseNaturalDate("2026-12-08", TODAY), TUESDAY);
assert.equal(dateResolve.parseNaturalDate("08/12", TODAY), TUESDAY);
assert.equal(dateResolve.parseNaturalDate("08/12/2026", TODAY), TUESDAY);
assert.equal(dateResolve.parseNaturalDate("hoje", TODAY), TODAY);
assert.equal(dateResolve.parseNaturalDate("ontem", TODAY), "2026-12-10");
assert.equal(dateResolve.parseNaturalDate("anteontem", TODAY), "2026-12-09");
assert.equal(dateResolve.parseNaturalDate("terça-feira", TODAY), TUESDAY);
assert.equal(dateResolve.parseNaturalDate("terca", TODAY), TUESDAY);
assert.equal(dateResolve.parseNaturalDate("segunda", TODAY), "2026-12-07");
assert.equal(
  dateResolve.parseNaturalDate("terça passada", TODAY),
  "2026-12-01",
);
// On Monday Dec 7, bare "sexta-feira" must wrap to last Friday Dec 4 (never future).
assert.equal(
  dateResolve.parseNaturalDate("sexta-feira", "2026-12-07"),
  "2026-12-04",
);
assert.equal(dateResolve.parseNaturalDate("2026-02-31", TODAY), null);
assert.equal(dateResolve.parseNaturalDate("algum dia aleatório", TODAY), null);

// Conversational prefix matching
assert.equal(
  projectMatch.resolveLoggableProjectReference("no projeto sicoob", [
    SICOOB,
    OPT_WEB,
  ]).project?.id,
  SICOOB.id,
);

// ─── 2. Navigation catalogue check ───────────────────────────────────

assert.equal(
  NAVIGATION_TARGETS.fill_day?.path,
  "/dashboard/time?reconstruct=1",
);
assert.ok(
  !NAVIGATION_TARGETS.suggestions?.description
    .toLowerCase()
    .includes("azure devops"),
  "/dashboard/suggestions must describe product feedback, not smart time suggestions",
);

// ─── 3. Operator policy & multi-step plan check ──────────────────────

assert.equal(OPERATOR_ACTIONS.apply_day_plan.reversible, true);
assert.equal(OPERATOR_ACTIONS.apply_day_plan.outward, false);
assert.equal(
  resolvePermission(
    "apply_day_plan",
    { ...DEFAULT_OPERATOR_SETTINGS, mode: "always_ask" },
    "member",
  ),
  "ask",
);
assert.equal(
  resolvePermission(
    "apply_day_plan",
    { ...DEFAULT_OPERATOR_SETTINGS, mode: "smart" },
    "member",
  ),
  "ask",
);
assert.equal(
  resolvePermission(
    "apply_day_plan",
    { ...DEFAULT_OPERATOR_SETTINGS, mode: "autopilot" },
    "member",
  ),
  "auto",
);

// ─── 4. Smart-suggestions tools harness ──────────────────────────────

let activeProjects: FakeProject[] = [SICOOB];
let planBuilder: (input: {
  date: string;
  targetMinutesOverride?: number;
  includePatternFill?: boolean;
  preferredProjectId?: string;
}) => DayPlan = () => {
  throw new Error("planBuilder not set");
};

type SmartToolsModule = {
  getSmartSuggestionsTool: AgentTool<Record<string, unknown>>;
  prepareDayPlanTool: AgentTool<Record<string, unknown>>;
};

const smartTools = loadModule<SmartToolsModule>(
  "src/lib/ai/tools/smart-suggestions-tools.ts",
  {
    "@/lib/ai/date-resolve": dateResolve,
    "@/lib/ai/duration": duration,
    "@/lib/ai/periods": periods,
    "@/lib/ai/project-match": projectMatch,
    "@/lib/ai/tools/read-tools": {
      listLoggableProjects: async (): Promise<FakeProject[]> => activeProjects,
    },
    "@/lib/ai/tools/types": {},
    "@/lib/time-assistant/day-plan": {
      DayPlanRejectedError: FakeDayPlanRejectedError,
      assertDayPlannable: async (_userId: string, date: string) => {
        if (date > TODAY) {
          throw new FakeDayPlanRejectedError(
            "future_date",
            "Não é possível reconstruir um dia futuro.",
          );
        }
        if (date === LOCKED_DATE) {
          throw new FakeDayPlanRejectedError(
            "period_locked",
            "Semana já submetida.",
          );
        }
      },
      buildDayPlanForUser: async (input: {
        userId: string;
        date: string;
        microsoftAccessToken: string | null;
        polish?: boolean;
        targetMinutesOverride?: number;
        includePatternFill?: boolean;
        preferredProjectId?: string;
      }): Promise<DayPlan> => planBuilder(input),
    },
    "@/lib/time-assistant/reconstruct": { MIN_GAP_MINUTES },
    "@/lib/utils": utils,
  },
);

function makeDayPlan(overrides: Partial<BuildDayPlanInput> = {}): DayPlan {
  const projects = activeProjects.map((p) => ({
    id: p.id,
    name: p.name,
    code: p.code,
    clientName: null,
    color: p.color,
    billable: p.billable,
    azureProjectId: null,
  }));

  return buildDeterministicDayPlan({
    date: TUESDAY,
    targetMinutes: 480,
    existingMinutes: 0,
    existingDescriptions: [],
    existingWorkItemIds: [],
    events: [
      {
        id: "evt-1",
        subject: "Daily de alinhamento",
        startIso: `${TUESDAY}T13:00:00Z`,
        endIso: `${TUESDAY}T13:30:00Z`,
        minutes: 30,
      },
    ],
    documents: [],
    calls: [],
    commitSessions: [
      {
        id: "cs-1",
        projectName: SICOOB.name,
        repositoryName: "gestao-social-web",
        startIso: `${TUESDAY}T14:00:00Z`,
        endIso: `${TUESDAY}T17:00:00Z`,
        minutes: 180,
        commitIds: ["a1", "b2", "c3"],
        commitCount: 3,
        substantiveCount: 3,
        headline: "Implementar fluxo de prestação de contas",
        branches: ["feat/prestacao"],
        workItemIds: [401],
        basis: "3 commits em janela contínua",
        url: null,
      },
    ],
    pullRequests: [],
    workItemProposals: [],
    dismissedFingerprints: [],
    patterns: [
      {
        projectId: SICOOB.id,
        projectName: SICOOB.name,
        projectColor: SICOOB.color,
        billable: true,
        description: "Desenvolvimento e acompanhamento de entregas",
        weight: 4,
      },
    ],
    projects,
    defaultBillable: true,
    warnings: [],
    sources: {
      calendar: true,
      calls: false,
      documents: false,
      attendance: false,
      transcripts: false,
      documentsNeedsConsent: false,
      attendanceNeedsConsent: false,
      transcriptsNeedsConsent: false,
      azureDevops: true,
      commits: true,
      patterns: true,
    },
    ...overrides,
  });
}

async function runTool(
  tool: AgentTool<Record<string, unknown>>,
  args: Record<string, unknown>,
  selectedDate?: string,
) {
  const cards: AssistantCard[] = [];
  const actions: OperatorStepAction[] = [];
  const ctx: ToolContext = {
    user: {
      userId: "u1",
      name: "Marcelo",
      email: "marcelo@optsolv.com",
      role: "member",
      weeklyCapacityHours: 40,
      timeZone: "America/Sao_Paulo",
      today: TODAY,
      selectedDate,
    },
    actor: { userId: "u1", role: "member" },
    emitCard: (card) => cards.push(card),
    emitAction: (action) => actions.push(action),
    getMicrosoftAccessToken: async () => "fake-token",
  };
  const parsed = tool.schema.parse(args);
  const result = await tool.execute(parsed, ctx);
  return { cards, actions, data: result.data as Record<string, unknown> };
}

async function main(): Promise<void> {
  // Case A: Exact screenshot scenario — single active project, STT garbled "livro",
  // "terça-feira", target "8h" → builds full 8h plan on SICOOB with 1-click confirmation.
  activeProjects = [SICOOB];
  planBuilder = ({
    date,
    targetMinutesOverride,
    includePatternFill,
    preferredProjectId,
  }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      includePatternFill,
      preferredProjectId,
    });

  {
    const { actions, data } = await runTool(smartTools.prepareDayPlanTool, {
      date: "terça-feira",
      project: "livro",
      targetDurationText: "8h",
    });

    assert.equal(actions.length, 1);
    const planAction = actions[0] as ApplyDayPlanAction;
    assert.equal(planAction.kind, "apply_day_plan");
    assert.equal(planAction.date, TUESDAY);
    assert.equal(planAction.planMinutes, 480, "Plan must total exact 8h");
    assert.equal(
      planAction.items.length,
      3,
      "Meeting + commit session + pattern fill",
    );
    assert.ok(
      planAction.items.every((item) => item.projectId === SICOOB.id),
      "All items must default to user's single active project",
    );
    assert.equal(
      planAction.requiresConfirmation,
      true,
      "Unrecognized STT project fallback must require 1-click confirmation even in autopilot",
    );
    assert.match(planAction.warnings[0] ?? "", /Não reconheci "livro"/);
    assert.equal(data.usedSingleProjectFallback, true);
  }

  // Case B: Clean explicit project ("SICOOB") with real signals + 2h already logged →
  // fills exact remaining 6h (total 8h) and allows autopilot execution (requiresConfirmation = false).
  planBuilder = ({
    date,
    targetMinutesOverride,
    includePatternFill,
    preferredProjectId,
  }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      existingMinutes: 120,
      includePatternFill,
      preferredProjectId,
    });

  {
    const { actions, data } = await runTool(smartTools.prepareDayPlanTool, {
      date: "terça-feira",
      project: "SICOOB",
      targetDurationText: "8h",
    });

    assert.equal(actions.length, 1);
    const planAction = actions[0] as ApplyDayPlanAction;
    assert.equal(planAction.existingMinutes, 120);
    assert.equal(planAction.planMinutes, 360, "Remaining gap to 8h is 6h");
    assert.equal(planAction.requiresConfirmation, false);
    assert.equal(data.projectResolved, true);

    // Multi-step plan integration with submit_timesheet
    const built = buildOperatorPlan(
      [
        planAction,
        {
          kind: "submit_timesheet",
          period: "2026-W50",
          periodLabel: "07/12/2026 – 13/12/2026",
          totalMinutes: 1200,
          entryCount: 4,
          warning: null,
        },
      ],
      "plan-1",
    );
    assert.ok(built.plan);
    assert.equal(built.plan.steps[0]?.action.kind, "apply_day_plan");
    assert.equal(built.plan.steps[1]?.action.kind, "submit_timesheet");
    const submitStep = built.plan.steps[1]?.action;
    assert.equal(submitStep?.kind, "submit_timesheet");
    if (submitStep?.kind === "submit_timesheet") {
      assert.equal(submitStep.totalMinutes, 1200 + 360);
      assert.equal(submitStep.entryCount, 4 + planAction.items.length);
    }
  }

  // Case C: Multi-project user with unrecognized project reference → keeps unassigned items null,
  // forces confirmation, returns candidates.
  activeProjects = [SICOOB, OPT_WEB];
  planBuilder = ({
    date,
    targetMinutesOverride,
    includePatternFill,
    preferredProjectId,
  }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      includePatternFill,
      preferredProjectId,
    });

  {
    const { actions, data } = await runTool(smartTools.prepareDayPlanTool, {
      date: "terça-feira",
      project: "projeto inexistente",
      targetDurationText: "8h",
    });
    assert.equal(actions.length, 1);
    const planAction = actions[0] as ApplyDayPlanAction;
    assert.equal(planAction.requiresConfirmation, true);
    assert.equal(
      planAction.items.some((item) => item.projectId === null),
      true,
      "Unassigned meeting stays unassigned for inline user choice",
    );
    assert.equal(data.projectResolved, false);
    assert.ok(Array.isArray(data.projectCandidates));
  }

  // Case D: Pattern-only plan (zero real signals) → must require confirmation even in autopilot.
  activeProjects = [SICOOB];
  planBuilder = ({
    date,
    targetMinutesOverride,
    includePatternFill,
    preferredProjectId,
  }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      events: [],
      commitSessions: [],
      includePatternFill,
      preferredProjectId,
    });

  {
    const { actions } = await runTool(smartTools.prepareDayPlanTool, {
      date: "terça-feira",
      project: "SICOOB",
      targetDurationText: "8h",
    });
    assert.equal(actions.length, 1);
    const planAction = actions[0] as ApplyDayPlanAction;
    assert.equal(planAction.requiresConfirmation, true);
    assert.ok(planAction.warnings.some((w) => w.includes("padrão histórico")));
  }

  // Case E: includePatternFill = false → returns only real evidence signals.
  planBuilder = ({
    date,
    targetMinutesOverride,
    includePatternFill,
    preferredProjectId,
  }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      includePatternFill,
      preferredProjectId,
    });

  {
    const { actions } = await runTool(smartTools.prepareDayPlanTool, {
      date: "terça-feira",
      project: "SICOOB",
      includePatternFill: false,
    });
    const planAction = actions[0] as ApplyDayPlanAction;
    assert.equal(
      planAction.items.some((item) => item.source === "pattern"),
      false,
    );
    assert.equal(planAction.planMinutes, 210);
  }

  // Case F: Day already complete (8h logged) → emits no action.
  planBuilder = ({ date, targetMinutesOverride }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      existingMinutes: 480,
    });

  {
    const { actions, data } = await runTool(smartTools.prepareDayPlanTool, {
      date: "terça-feira",
      targetDurationText: "8h",
    });
    assert.equal(actions.length, 0);
    assert.equal(data.status, "day_already_complete");
  }

  // Case G: Locked period & future date → emit no action.
  {
    const locked = await runTool(smartTools.prepareDayPlanTool, {
      date: LOCKED_DATE,
    });
    assert.equal(locked.actions.length, 0);
    assert.equal(locked.data.status, "period_locked");

    const future = await runTool(smartTools.prepareDayPlanTool, {
      date: "2026-12-20",
    });
    assert.equal(future.actions.length, 0);
    assert.equal(future.data.status, "invalid_date");
  }

  // Case H: Read-only get_smart_suggestions emits smart_suggestions card & respects selectedDate.
  planBuilder = ({ date, targetMinutesOverride }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
    });

  {
    const { cards, actions, data } = await runTool(
      smartTools.getSmartSuggestionsTool,
      {},
      TUESDAY,
    );
    assert.equal(actions.length, 0);
    assert.equal(cards.length, 1);
    assert.equal(cards[0]?.kind, "smart_suggestions");
    if (cards[0]?.kind === "smart_suggestions") {
      assert.equal(cards[0].date, TUESDAY);
      assert.equal(cards[0].planMinutes, 480);
    }
    assert.equal(data.status, "ok");
  }

  console.log(
    "✓ Smart suggestions (TimeBot): natural dates, single-project STT resilience, scaling to target, safety gates, multi-step plans & read card",
  );

  await verifyBatchUndoRoute();

  if (process.argv.includes("--live")) {
    await verifyLiveFoundryFlow();
  }
}

async function verifyBatchUndoRoute(): Promise<void> {
  class FakeLockedPeriodError extends Error {}

  interface FakeLogRow {
    id: string;
    userId: string;
    kind: string;
    status: string;
    resultId: string | null;
    params: string | null;
    undoneAt: Date | null;
  }

  interface FakeEntryRow {
    id: string;
    userId: string;
    date: string;
    projectId: string;
    deletedAt: Date | null;
    timesheetId: string | null;
  }

  let authenticated = true;
  let lockEntryId: string | null = null;
  const clearedPrefixes: string[] = [];

  const logs = new Map<string, FakeLogRow>([
    [
      "log-batch-1",
      {
        id: "log-batch-1",
        userId: "u1",
        kind: "apply_day_plan",
        status: "executed",
        resultId: "e1",
        params: JSON.stringify({
          date: TUESDAY,
          entryIds: ["e1", "e2", "e3"],
          totalMinutes: 480,
          count: 3,
        }),
        undoneAt: null,
      },
    ],
    [
      "log-batch-locked",
      {
        id: "log-batch-locked",
        userId: "u1",
        kind: "apply_day_plan",
        status: "executed",
        resultId: "e4",
        params: JSON.stringify({
          date: LOCKED_DATE,
          entryIds: ["e4", "e5"],
          totalMinutes: 240,
          count: 2,
        }),
        undoneAt: null,
      },
    ],
  ]);

  const entries = new Map<string, FakeEntryRow>([
    [
      "e1",
      {
        id: "e1",
        userId: "u1",
        date: TUESDAY,
        projectId: SICOOB.id,
        deletedAt: null,
        timesheetId: null,
      },
    ],
    [
      "e2",
      {
        id: "e2",
        userId: "u1",
        date: TUESDAY,
        projectId: SICOOB.id,
        deletedAt: null,
        timesheetId: null,
      },
    ],
    [
      "e3",
      {
        id: "e3",
        userId: "u1",
        date: TUESDAY,
        projectId: SICOOB.id,
        deletedAt: null,
        timesheetId: null,
      },
    ],
    [
      "e4",
      {
        id: "e4",
        userId: "u1",
        date: LOCKED_DATE,
        projectId: SICOOB.id,
        deletedAt: null,
        timesheetId: "ts-locked",
      },
    ],
    [
      "e5",
      {
        id: "e5",
        userId: "u1",
        date: LOCKED_DATE,
        projectId: SICOOB.id,
        deletedAt: null,
        timesheetId: "ts-locked",
      },
    ],
  ]);

  const logTable = {
    id: "log.id",
    userId: "log.userId",
    status: "log.status",
    undoneAt: "log.undoneAt",
  };
  const entryTable = {
    id: "entry.id",
    userId: "entry.userId",
  };

  let lastLogQueryId = "";
  let lastBatchEntryIds: string[] = [];

  const route = loadModule<{
    PATCH: (
      req: Request,
      ctx: { params: Promise<{ id: string }> },
    ) => Promise<Response>;
  }>("src/app/api/operator/log/[id]/route.ts", {
    "drizzle-orm": {
      and: (...parts: unknown[]) => parts,
      eq: (col: unknown, val: unknown) => {
        if (col === logTable.id && typeof val === "string") {
          lastLogQueryId = val;
        }
        return { col, val };
      },
      inArray: (col: unknown, vals: unknown[]) => {
        if (col === entryTable.id) {
          lastBatchEntryIds = vals.filter(
            (item): item is string => typeof item === "string",
          );
        }
        return { col, vals };
      },
      isNull: (col: unknown) => ({ isNull: col }),
    },
    "@/lib/access-control": {
      getActiveSession: async () =>
        authenticated ? { user: { id: "u1" } } : null,
    },
    "@/lib/db/schema": {
      operatorActionLog: logTable,
      timeEntry: entryTable,
    },
    "@/lib/time-assistant/cache": {
      clearCachedSuggestionsByPrefix: (prefix: string) => {
        clearedPrefixes.push(prefix);
      },
    },
    "@/lib/time-entry-locks": {
      LockedTimesheetPeriodError: FakeLockedPeriodError,
    },
    "@/lib/time-entry-timesheet": {
      lockTimeEntryForMutation: async (
        _tx: unknown,
        item: { id: string },
      ): Promise<boolean> => {
        if (lockEntryId && item.id === lockEntryId) {
          throw new FakeLockedPeriodError("Período submetido ou aprovado.");
        }
        return true;
      },
    },
    "@/lib/validations/operator.schema": { undoOperatorLogSchema },
    "@/lib/db": {
      db: {
        query: {
          operatorActionLog: {
            findFirst: async () => logs.get(lastLogQueryId) ?? null,
          },
          timeEntry: {
            findMany: async () =>
              lastBatchEntryIds
                .map((id) => entries.get(id))
                .filter((row): row is FakeEntryRow => Boolean(row)),
            findFirst: async () => null,
          },
        },
        transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
          const snapshotEntries = new Map(
            [...entries.entries()].map(([k, v]) => [k, { ...v }]),
          );
          const snapshotLogs = new Map(
            [...logs.entries()].map(([k, v]) => [k, { ...v }]),
          );
          const tx = {
            query: {
              operatorActionLog: {
                findFirst: async () => {
                  const row = logs.get(lastLogQueryId);
                  return row && row.status === "executed" && !row.undoneAt
                    ? { id: row.id }
                    : null;
                },
              },
            },
            update: (table: unknown) => ({
              set: (values: Record<string, unknown>) => ({
                where: async () => {
                  if (table === entryTable) {
                    for (const id of lastBatchEntryIds) {
                      const row = entries.get(id);
                      if (row && "deletedAt" in values) {
                        row.deletedAt = values.deletedAt as Date | null;
                      }
                    }
                  } else if (table === logTable) {
                    const row = logs.get(lastLogQueryId);
                    if (row) {
                      row.status = String(values.status ?? row.status);
                      row.undoneAt = (values.undoneAt as Date | null) ?? null;
                    }
                  }
                },
              }),
            }),
          };
          try {
            return await fn(tx);
          } catch (error) {
            entries.clear();
            for (const [k, v] of snapshotEntries) entries.set(k, v);
            logs.clear();
            for (const [k, v] of snapshotLogs) logs.set(k, v);
            throw error;
          }
        },
      },
    },
  });

  const makeReq = (body: unknown = { action: "undo" }): Request =>
    new Request("https://example.invalid/api/operator/log/id", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  // 401 unauthenticated
  authenticated = false;
  assert.equal(
    (
      await route.PATCH(makeReq(), {
        params: Promise.resolve({ id: "log-batch-1" }),
      })
    ).status,
    401,
  );
  authenticated = true;

  // 400 invalid action
  assert.equal(
    (
      await route.PATCH(makeReq({ action: "noop" }), {
        params: Promise.resolve({ id: "log-batch-1" }),
      })
    ).status,
    400,
  );

  // 200 atomic batch undo: soft-deletes all 3 entries and clears cache
  const okRes = await route.PATCH(makeReq(), {
    params: Promise.resolve({ id: "log-batch-1" }),
  });
  assert.equal(okRes.status, 200);
  const okJson = (await okRes.json()) as {
    undone: boolean;
    removedCount: number;
    entryIds: string[];
  };
  assert.equal(okJson.undone, true);
  assert.equal(okJson.removedCount, 3);
  assert.deepEqual(okJson.entryIds, ["e1", "e2", "e3"]);
  assert.equal(typeof entries.get("e1")?.deletedAt?.toISOString, "function");
  assert.equal(typeof entries.get("e2")?.deletedAt?.toISOString, "function");
  assert.equal(typeof entries.get("e3")?.deletedAt?.toISOString, "function");
  assert.equal(logs.get("log-batch-1")?.status, "undone");
  assert.deepEqual(clearedPrefixes, ["u1:"]);

  // 409 double undo
  const repeatRes = await route.PATCH(makeReq(), {
    params: Promise.resolve({ id: "log-batch-1" }),
  });
  assert.equal(repeatRes.status, 409);

  // 409 locked timesheet rolls back entire batch (zero entries deleted)
  lockEntryId = "e5";
  const lockedRes = await route.PATCH(makeReq(), {
    params: Promise.resolve({ id: "log-batch-locked" }),
  });
  assert.equal(lockedRes.status, 409);
  assert.equal(entries.get("e4")?.deletedAt, null);
  assert.equal(entries.get("e5")?.deletedAt, null);
  assert.equal(logs.get("log-batch-locked")?.status, "executed");

  console.log(
    "✓ Batch undo route (PATCH /api/operator/log/[id]): atomic multi-entry rollback, double-undo 409, locked-period rollback & cache clear",
  );
}

async function verifyLiveFoundryFlow(): Promise<void> {
  const providers = resolveProviderChain();
  assert.ok(
    providers.length > 0,
    "Live check requires a configured Azure Foundry provider in .env.local",
  );

  activeProjects = [SICOOB];
  planBuilder = ({
    date,
    targetMinutesOverride,
    includePatternFill,
    preferredProjectId,
  }) =>
    makeDayPlan({
      date,
      targetMinutes: targetMinutesOverride ?? 480,
      includePatternFill,
      preferredProjectId,
    });

  // Expose the real smart-suggestions tools + a decoy navigate_to so we verify
  // the real LLM chooses prepare_day_plan (not navigate_to "suggestions"!).
  const decoyNavigateTool: AgentTool<{ target?: string }> = {
    name: "navigate_to",
    description:
      "Abre uma tela do sistema. Use fill_day para Preencher meu dia; suggestions é apenas o mural de feedback do produto.",
    parameters: {
      type: "object",
      properties: {
        target: {
          type: "string",
          enum: Object.keys(NAVIGATION_TARGETS),
        },
      },
    },
    schema: {
      safeParse: (value: unknown) => ({
        success: true as const,
        data: (value ?? {}) as { target?: string },
      }),
    } as unknown as AgentTool<{ target?: string }>["schema"],
    label: () => "Navegar",
    execute: async (args) => ({ data: { status: "navigation_ready", args } }),
  };

  const liveTools = [
    smartTools.getSmartSuggestionsTool,
    smartTools.prepareDayPlanTool,
    decoyNavigateTool,
  ];
  const toolSpecs = liveTools.map(toToolSpec);
  const provider = providers[0];
  assert.ok(provider);

  const settings = {
    ...DEFAULT_OPERATOR_SETTINGS,
    mode: "autopilot" as const,
  };
  const system = [
    TIMEBOT_SYSTEM_PROMPT,
    renderAutonomyForPrompt(settings, "member"),
    [
      "## Estado atual do usuário (dados reais, já consultados)",
      "- Nome: Marcelo · Função: Colaborador",
      "- Hoje: sexta-feira, 11 de dezembro de 2026 (2026-12-11)",
      "- Calendário desta semana (2026-W50): seg 07/12/2026 (2026-12-07), ter 08/12/2026 (2026-12-08), qua 09/12/2026 (2026-12-09), qui 10/12/2026 (2026-12-10), sex 11/12/2026 (2026-12-11), sáb 12/12/2026 (2026-12-12), dom 13/12/2026 (2026-12-13)",
      "- Horas hoje: 0min",
      "- Horas nesta semana (2026-W50): 6h de 40h",
      "- Timesheet desta semana: open",
      '- Projeto único ativo do usuário: SICOOB - Gestão de Projetos Sociais [SICOOB-GEST-O-B4FB82] (use-o quando o usuário se referir a "o projeto" ou "meu projeto")',
    ].join("\n"),
  ].join("\n\n");

  // Exact prompt from the user's screenshot!
  const screenshotPrompt =
    "Como você pegar todas as sugestões inteligentes e cadastrar elas pra mim ali no projeto? O projeto livro organizado corretamente até dá 8 horas na terça-feira?";

  const calledTools: Array<{ name: string; args: Record<string, unknown> }> =
    [];
  const emittedActions: OperatorStepAction[] = [];

  const turns: Parameters<typeof provider.streamChat>[0]["turns"] = [
    { role: "user", content: "Quais são meus projetos ativos?" },
    {
      role: "assistant",
      content:
        "Você tem 1 projeto ativo: **SICOOB - Gestão de Projetos Sociais** (`SICOOB-GEST-O-B4FB82`).",
    },
    { role: "user", content: screenshotPrompt },
  ];

  let finalText = "";
  for (let round = 0; round < 3; round++) {
    const toolCalls: Array<{
      id: string;
      name: string;
      args: Record<string, unknown>;
    }> = [];
    let providerOutput: Record<string, unknown>[] | undefined;
    let roundText = "";

    for await (const chunk of provider.streamChat({
      system,
      turns,
      tools: toolSpecs,
      signal: AbortSignal.timeout(60_000),
    })) {
      if (chunk.type === "continuation") providerOutput = chunk.items;
      if (chunk.type === "text") {
        roundText += chunk.text;
        finalText += chunk.text;
      }
      if (chunk.type === "tool_call") toolCalls.push(chunk.call);
    }

    if (toolCalls.length === 0) break;

    turns.push({
      role: "assistant",
      content: roundText || undefined,
      toolCalls,
      providerOutput,
    });

    for (const call of toolCalls) {
      calledTools.push({ name: call.name, args: call.args });
      const tool = liveTools.find((item) => item.name === call.name);
      assert.ok(tool, `Unexpected tool called: ${call.name}`);
      const parsed = tool.schema.safeParse(call.args ?? {});
      assert.equal(parsed.success, true, `Invalid args for ${call.name}`);
      const res = await tool.execute(parsed.data, {
        user: {
          userId: "u1",
          name: "Marcelo",
          email: "marcelo@optsolv.com",
          role: "member",
          weeklyCapacityHours: 40,
          timeZone: "America/Sao_Paulo",
          today: TODAY,
        },
        actor: { userId: "u1", role: "member" },
        emitCard: () => undefined,
        emitAction: (action: OperatorStepAction) => emittedActions.push(action),
        getMicrosoftAccessToken: async () => "fake-token",
      });
      turns.push({
        role: "tool",
        toolCallId: call.id,
        toolName: call.name,
        toolResult: res.data,
      });
    }
  }

  // Must NEVER navigate to /dashboard/suggestions
  assert.equal(
    calledTools.some(
      (call) =>
        call.name === "navigate_to" && call.args.target === "suggestions",
    ),
    false,
    "Live LLM must never confuse /dashboard/suggestions with smart time suggestions",
  );
  // Must call prepare_day_plan!
  assert.equal(
    calledTools.some((call) => call.name === "prepare_day_plan"),
    true,
    `Expected live LLM to call prepare_day_plan, got: ${JSON.stringify(calledTools)}`,
  );
  // Must produce an apply_day_plan action for Tuesday totaling 8h on SICOOB!
  const planAction = emittedActions.find(
    (action): action is ApplyDayPlanAction => action.kind === "apply_day_plan",
  );
  assert.ok(planAction, "Expected apply_day_plan action to be emitted");
  assert.equal(planAction.date, TUESDAY, "Expected Tuesday 2026-12-08");
  assert.equal(planAction.planMinutes, 480, "Expected 8h (480 min) plan");
  assert.ok(
    planAction.items.every((item) => item.projectId === SICOOB.id),
    "Every item must resolve to SICOOB",
  );
  assert.ok(finalText.trim().length > 0, "Expected non-empty Portuguese reply");

  console.log(
    `✓ Live Foundry E2E (${provider.model}): screenshot prompt → prepare_day_plan(${TUESDAY}, 8h, SICOOB) → reply: "${finalText.trim().slice(0, 140)}"`,
  );

  // Silence unused type import warning if AgentEvent is referenced only in docs
  const _check: AgentEvent["type"] = "done";
  assert.equal(_check, "done");
}

main().catch((error: unknown) => {
  console.error("[verify-ai-smart-suggestions]", error);
  process.exitCode = 1;
});
