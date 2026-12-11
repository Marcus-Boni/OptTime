/**
 * Regressão ponta a ponta do `prepare_time_entry` em lote (Optbot):
 * mesmo pedido → mesmo projeto em todas as datas, vários projetos por pedido,
 * datas bloqueadas/futuras ignoradas. Banco e rede ficam inertes (mocks).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as dateResolve from "@/lib/ai/date-resolve";
import * as duration from "@/lib/ai/duration";
import * as uiCommands from "@/lib/ai/operator/ui-commands";
import * as projectMatch from "@/lib/ai/project-match";
import type { AgentTool, ToolContext } from "@/lib/ai/tools/types";
import type { OperatorStepAction } from "@/lib/ai/types";
import * as utils from "@/lib/utils";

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
    console,
  });
  return exports as T;
}

interface FakeProject {
  id: string;
  name: string;
  code: string;
  color: string;
  isMember: boolean;
}

const FASE_2 = "ARCELORMITTAL - Diagnóstico Pátio de Sucatas — Fase 2";
const loggable: FakeProject[] = [
  {
    id: "arc-f2",
    name: FASE_2,
    code: "ARCELORMITTAL-376-F2",
    color: "#111",
    isMember: true,
  },
  {
    id: "arc-f1",
    name: "ARCELORMITTAL - Diagnóstico Pátio de Sucatas — Fase 1",
    code: "ARCELORMITTAL-376-F1",
    color: "#222",
    isMember: true,
  },
  {
    id: "opt-web",
    name: "OptSolv Web",
    code: "OPT-WEB",
    color: "#333",
    isMember: true,
  },
  {
    id: "opt-mob",
    name: "OptSolv Mobile",
    code: "OPT-MOB",
    color: "#444",
    isMember: true,
  },
];

const LOCKED_DATE = "2026-11-05";
const inert = new Proxy({}, { get: () => (): undefined => undefined });

type WriteModule = {
  prepareTimeEntryTool: AgentTool<Record<string, unknown>>;
};

const writeTools = loadModule<WriteModule>("src/lib/ai/tools/write-tools.ts", {
  "@/app/(dashboard)/dashboard/settings/tabs": { SETTINGS_TABS: [] },
  "@/lib/ai/date-resolve": dateResolve,
  "@/lib/ai/duration": duration,
  "@/lib/ai/operator/navigation": inert,
  "@/lib/ai/operator/ui-commands": uiCommands,
  "@/lib/ai/periods": inert,
  "@/lib/ai/project-match": projectMatch,
  "@/lib/ai/tools/entry-period": {
    getTimeEntryPeriodBlock: async (_userId: string, date: string) =>
      date === LOCKED_DATE
        ? {
            label: "Período bloqueado",
            data: { status: "period_locked", date },
          }
        : null,
  },
  "@/lib/capacity": inert,
  "@/lib/db": { db: inert },
  "@/lib/db/schema": inert,
  "@/lib/holidays/service": inert,
  "@/lib/timesheet-periods": inert,
  "@/lib/timesheet-status": inert,
  "@/lib/utils": utils,
  "./read-tools": {
    listLoggableProjects: async (): Promise<FakeProject[]> => loggable,
    matchProject: (reference: string, projects: FakeProject[]) =>
      projectMatch.resolveProjectReference(reference, projects).project,
  },
  "./types": {},
});

interface RunResult {
  actions: Extract<OperatorStepAction, { kind: "create_time_entry" }>[];
  data: Record<string, unknown>;
}

async function run(args: Record<string, unknown>): Promise<RunResult> {
  const actions: RunResult["actions"] = [];
  const ctx = {
    user: { userId: "u1", today: "2026-11-29" },
    actor: { userId: "u1", role: "member" },
    emitCard: (): void => undefined,
    emitAction: (action: OperatorStepAction): void => {
      if (action.kind === "create_time_entry") actions.push(action);
    },
  } as unknown as ToolContext;
  const parsed = writeTools.prepareTimeEntryTool.schema.parse(args);
  const result = await writeTools.prepareTimeEntryTool.execute(parsed, ctx);
  return { actions, data: result.data as Record<string, unknown> };
}

/** Dados vindos do módulo isolado (vm) têm outro realm de Array. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const DAYS = ["2026-11-03", "2026-11-04", "2026-11-06", "2026-11-07"];

async function main(): Promise<void> {
  // 1. Caso real do Estevão: 4 dias, 1 projeto → todos resolvidos igual.
  for (const projectText of [
    FASE_2,
    "ARCELORMITTEL-376-F2",
    "arcelormittal 376 f2",
  ]) {
    const { actions } = await run({
      project: projectText,
      description: "Atividade no projeto",
      dates: DAYS,
      durationMinutes: 30,
    });
    assert.equal(actions.length, 4, `4 cartões para "${projectText}"`);
    assert.deepEqual(
      actions.map((a) => a.date),
      DAYS,
    );
    for (const action of actions) {
      assert.equal(action.projectId, "arc-f2");
      assert.equal(action.warning, null);
      assert.equal(action.durationMinutes, 30);
    }
  }

  // 2. Vários projetos × vários dias (lista explícita).
  {
    const { actions, data } = await run({
      projects: ["ARCELORMITTAL-376-F2", "OptSolv Web", "opt-mob"],
      description: "Atividade",
      dates: DAYS,
      durationMinutes: 30,
    });
    assert.equal(actions.length, 12);
    for (const id of ["arc-f2", "opt-web", "opt-mob"]) {
      assert.equal(actions.filter((a) => a.projectId === id).length, 4);
    }
    assert.ok(actions.every((a) => a.warning === null));
    assert.equal(data.projectResolved, true);
  }

  // 3. Modelo junta tudo em um texto só: "A, B e C".
  {
    const { actions } = await run({
      project: "OptSolv Web, OptSolv Mobile e ARCELORMITTAL-376-F2",
      description: "Atividade",
      dates: DAYS,
      durationMinutes: 30,
    });
    assert.equal(actions.length, 12);
    assert.equal(new Set(actions.map((a) => a.projectId)).size, 3);
  }

  // 4. Um projeto não identificado não contamina os demais.
  {
    const { actions, data } = await run({
      projects: ["OptSolv Web", "Projeto Que Não Existe"],
      description: "Atividade",
      dates: ["2026-11-03", "2026-11-04"],
      durationMinutes: 30,
    });
    assert.equal(actions.length, 4);
    const web = actions.filter((a) => a.projectId === "opt-web");
    const missing = actions.filter((a) => a.projectId === null);
    assert.equal(web.length, 2);
    assert.ok(web.every((a) => a.warning === null));
    assert.equal(missing.length, 2);
    assert.ok(missing.every((a) => a.warning !== null));
    assert.equal(data.projectResolved, false);
    assert.deepEqual(plain(data.unresolvedProjects), [
      "Projeto Que Não Existe",
    ]);
  }

  // 5. Ambíguo nunca escolhe sozinho e devolve candidatos.
  {
    const { actions, data } = await run({
      project: "ARCELORMITTAL",
      description: "Atividade",
      dates: ["2026-11-03"],
      durationMinutes: 30,
    });
    assert.equal(actions.length, 1);
    assert.equal(actions[0].projectId, null);
    const projects = data.projects as { candidates?: string[] }[];
    assert.equal(projects[0].candidates?.length, 2);
  }

  // 6. Datas bloqueadas e futuras são ignoradas e reportadas; duplicatas somem.
  {
    const { actions, data } = await run({
      project: "OptSolv Web",
      projects: ["OptSolv Web", "OPT-WEB"],
      description: "Atividade",
      dates: ["2026-11-03", "2026-11-03", LOCKED_DATE, "2026-12-15"],
      durationMinutes: 30,
    });
    assert.deepEqual(
      actions.map((a) => a.date),
      ["2026-11-03"],
    );
    assert.deepEqual(plain(data.skippedLockedDates), [LOCKED_DATE]);
    assert.deepEqual(plain(data.skippedInvalidDates), ["2026-12-15"]);
  }

  // 7. Compatibilidade: chamada antiga (project + date) continua valendo.
  {
    const { actions } = await run({
      project: "OptSolv Web",
      description: "Atividade",
      date: "2026-11-03",
      durationText: "1h30",
    });
    assert.equal(actions.length, 1);
    assert.equal(actions[0].durationMinutes, 90);
  }

  // 8. Todas as datas bloqueadas/futuras: nada é emitido.
  {
    const { actions, data } = await run({
      project: "OptSolv Web",
      description: "Atividade",
      dates: [LOCKED_DATE],
    });
    assert.equal(actions.length, 0);
    assert.equal(data.status, "period_locked");
  }

  console.log("verify-ai-time-entry-batch: ok");
}

main().catch((error: unknown) => {
  console.error("[verify-ai-time-entry-batch]", error);
  process.exit(1);
});
