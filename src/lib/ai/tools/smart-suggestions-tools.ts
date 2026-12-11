/**
 * TimeBot — Smart Suggestions & Day Plan tools.
 *
 * Bridges the same deterministic "Preencher meu dia" engine used by the web
 * dialog and MCP server directly into TimeBot, so users can inspect, balance
 * against a target (e.g. 8h on Tuesday), assign a project and register all
 * smart suggestions in a single atomic confirmation flow.
 */

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseNaturalDate } from "@/lib/ai/date-resolve";
import { parseDurationText } from "@/lib/ai/duration";
import { formatDayLabel, formatWeekdayLabel } from "@/lib/ai/periods";
import { resolveLoggableProjectReference } from "@/lib/ai/project-match";
import { listLoggableProjects } from "@/lib/ai/tools/read-tools";
import type { AgentTool, ToolContext } from "@/lib/ai/tools/types";
import type {
  DayPlanActionItem,
  SmartSuggestionsSources,
} from "@/lib/ai/types";
import {
  assertDayPlannable,
  buildDayPlanForUser,
  DayPlanRejectedError,
} from "@/lib/time-assistant/day-plan";
import { MIN_GAP_MINUTES } from "@/lib/time-assistant/reconstruct";
import { formatDuration } from "@/lib/utils";
import type {
  DayPlan,
  DayPlanItem,
  ReconstructSourceKind,
} from "@/types/reconstruct";

const SOURCE_KINDS = [
  "calendar",
  "teams_attendance",
  "teams_call",
  "document",
  "pull_request",
  "commits",
  "work_item",
  "pattern",
] as const;

const sourceKindSchema = z.enum(SOURCE_KINDS);

const SOURCE_LABELS: Record<ReconstructSourceKind, string> = {
  calendar: "Calendário",
  teams_attendance: "Teams real",
  teams_call: "Chamada Teams",
  document: "Documento",
  pull_request: "Pull Request",
  commits: "Commits",
  work_item: "Work Item",
  pattern: "Padrão",
};

interface ResolvedProjectChoice {
  requested: string | null;
  project: {
    id: string;
    name: string;
    code: string;
    color: string;
    billable: boolean;
  } | null;
  /** True when the user passed an unrecognized reference and we fell back to their only active project. */
  usedSingleProjectFallback: boolean;
  /** True when no project was passed and we pre-filled missing items with the user's only active project. */
  autoFilledSingleActive: boolean;
  unresolvedReference: string | null;
  candidates: Array<{ id: string; name: string; code: string }>;
}

function resolveTargetMinutes(
  targetMinutes: number | undefined,
  targetDurationText: string | undefined,
): number | undefined {
  if (typeof targetMinutes === "number" && Number.isFinite(targetMinutes)) {
    return Math.max(15, Math.min(24 * 60, Math.round(targetMinutes)));
  }

  if (targetDurationText?.trim()) {
    const parsed = parseDurationText(targetDurationText);
    if (parsed !== null) {
      return Math.max(15, Math.min(24 * 60, parsed));
    }
  }

  return undefined;
}

function resolveRequestedDate(
  rawDate: string | undefined,
  ctx: ToolContext,
): { ok: true; date: string } | { ok: false; message: string } {
  const defaultDate =
    ctx.user.selectedDate && ctx.user.selectedDate <= ctx.user.today
      ? ctx.user.selectedDate
      : ctx.user.today;

  if (!rawDate || !rawDate.trim()) {
    return { ok: true, date: defaultDate };
  }

  const parsed = parseNaturalDate(rawDate, ctx.user.today, {
    preferPast: true,
  });

  if (!parsed) {
    return {
      ok: false,
      message: `Não consegui interpretar a data "${rawDate}". Informe um dia válido (ex.: "terça-feira", "ontem" ou YYYY-MM-DD).`,
    };
  }

  if (parsed > ctx.user.today) {
    return {
      ok: false,
      message: `A data ${formatDayLabel(parsed)} está no futuro. Só é possível consultar ou registrar sugestões até hoje.`,
    };
  }

  return { ok: true, date: parsed };
}

async function resolveProjectChoice(
  requestedRaw: string | undefined,
  ctx: ToolContext,
): Promise<{
  choice: ResolvedProjectChoice;
  loggable: Array<{
    id: string;
    name: string;
    code: string;
    color: string;
    isMember: boolean;
  }>;
}> {
  const loggable = await listLoggableProjects(ctx);
  const requested = requestedRaw?.trim() || null;

  if (!requested) {
    if (loggable.length === 1 && loggable[0]) {
      return {
        loggable,
        choice: {
          requested: null,
          project: {
            id: loggable[0].id,
            name: loggable[0].name,
            code: loggable[0].code,
            color: loggable[0].color,
            billable: true,
          },
          usedSingleProjectFallback: false,
          autoFilledSingleActive: true,
          unresolvedReference: null,
          candidates: [],
        },
      };
    }

    return {
      loggable,
      choice: {
        requested: null,
        project: null,
        usedSingleProjectFallback: false,
        autoFilledSingleActive: false,
        unresolvedReference: null,
        candidates: [],
      },
    };
  }

  const match = resolveLoggableProjectReference(requested, loggable);
  if (match.project) {
    return {
      loggable,
      choice: {
        requested,
        project: {
          id: match.project.id,
          name: match.project.name,
          code: match.project.code,
          color: match.project.color,
          billable: true,
        },
        usedSingleProjectFallback: false,
        autoFilledSingleActive: false,
        unresolvedReference: null,
        candidates: [],
      },
    };
  }

  // Speech-to-text often mangles a project reference when the user only has
  // one active project ("no projeto livro" instead of "ali no projeto").
  // Pre-select the unique project so the user gets an actionable plan, while
  // flagging it for mandatory 1-click confirmation.
  if (loggable.length === 1 && loggable[0]) {
    return {
      loggable,
      choice: {
        requested,
        project: {
          id: loggable[0].id,
          name: loggable[0].name,
          code: loggable[0].code,
          color: loggable[0].color,
          billable: true,
        },
        usedSingleProjectFallback: true,
        autoFilledSingleActive: false,
        unresolvedReference: requested,
        candidates: [
          {
            id: loggable[0].id,
            name: loggable[0].name,
            code: loggable[0].code,
          },
        ],
      },
    };
  }

  const candidates =
    match.candidates.length > 0 ? match.candidates : loggable.slice(0, 8);

  return {
    loggable,
    choice: {
      requested,
      project: null,
      usedSingleProjectFallback: false,
      autoFilledSingleActive: false,
      unresolvedReference: requested,
      candidates: candidates.map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
      })),
    },
  };
}

function projectBillableFlag(
  plan: DayPlan,
  projectId: string,
  overrideBillable: boolean | undefined,
): boolean {
  if (overrideBillable !== undefined) return overrideBillable;
  const fromPlan = plan.projects.find((item) => item.id === projectId);
  return (fromPlan?.billable ?? true) && plan.defaultBillable;
}

function mapPlanItems(
  plan: DayPlan,
  options: {
    choice: ResolvedProjectChoice;
    projectAssignment: "fill_missing" | "override_all";
    excludeSources?: ReconstructSourceKind[];
    billableOverride?: boolean;
  },
): { items: DayPlanActionItem[]; filledUnassignedCount: number } {
  const excluded = new Set(options.excludeSources ?? []);
  const targetProject = options.choice.project;
  let filledUnassignedCount = 0;

  const items: DayPlanActionItem[] = plan.items
    .filter((item) => !excluded.has(item.source))
    .map((item: DayPlanItem): DayPlanActionItem => {
      const shouldOverride =
        targetProject !== null &&
        (options.projectAssignment === "override_all" ||
          item.projectId === null);

      if (shouldOverride && item.projectId === null) {
        filledUnassignedCount += 1;
      }

      const resolvedProjectId = shouldOverride
        ? (targetProject?.id ?? null)
        : item.projectId;
      const resolvedProjectName = shouldOverride
        ? (targetProject?.name ?? item.projectName)
        : item.projectName;
      const resolvedProjectColor = shouldOverride
        ? (targetProject?.color ?? null)
        : item.projectColor || null;
      const billable =
        options.billableOverride !== undefined
          ? options.billableOverride
          : shouldOverride && resolvedProjectId
            ? projectBillableFlag(
                plan,
                resolvedProjectId,
                options.billableOverride,
              )
            : item.billable;

      return {
        id: item.id,
        projectId: resolvedProjectId,
        projectName: resolvedProjectName,
        projectColor: resolvedProjectColor,
        description: item.description,
        minutes: item.minutes,
        estimatedMinutes: item.estimatedMinutes,
        startsAt: item.startsAt,
        billable,
        azureWorkItemId: item.azureWorkItemId,
        azureWorkItemTitle: item.azureWorkItemTitle,
        source: item.source,
        sourceId: item.sourceId,
        confidence: item.confidence,
        evidence: item.evidence,
      };
    });

  return { items, filledUnassignedCount };
}

function compactSources(plan: DayPlan): SmartSuggestionsSources {
  return {
    calendar: plan.sources.calendar,
    calls: plan.sources.calls ?? false,
    documents: plan.sources.documents,
    azureDevops: plan.sources.azureDevops,
    commits: plan.sources.commits,
    patterns: plan.sources.patterns,
  };
}

function summarizeForModel(
  plan: DayPlan,
  items: DayPlanActionItem[],
  planMinutes: number,
  wasScaledDown: boolean,
) {
  return {
    date: plan.date,
    weekday: formatWeekdayLabel(plan.date),
    dateLabel: formatDayLabel(plan.date),
    target: formatDuration(plan.targetMinutes),
    targetMinutes: plan.targetMinutes,
    alreadyLogged: formatDuration(plan.existingMinutes),
    alreadyLoggedMinutes: plan.existingMinutes,
    gapMinutes: plan.gapMinutes,
    plannedTotal: formatDuration(planMinutes),
    planMinutes,
    projectedTotal: formatDuration(plan.existingMinutes + planMinutes),
    wasScaledDown,
    itemCount: items.length,
    unresolvedProjectCount: items.filter((item) => !item.projectId).length,
    items: items.map((item) => ({
      source: SOURCE_LABELS[item.source],
      project: item.projectId ? item.projectName : null,
      description: item.description,
      duration: formatDuration(item.minutes),
      minutes: item.minutes,
      workItem: item.azureWorkItemId,
      confidence: item.confidence,
    })),
    sources: compactSources(plan),
    warnings: plan.warnings,
  };
}

async function loadPlanSafely(
  ctx: ToolContext,
  input: {
    date: string;
    targetMinutesOverride?: number;
    includePatternFill?: boolean;
    preferredProjectId?: string;
  },
): Promise<
  | { ok: true; plan: DayPlan }
  | { ok: false; status: "future_date" | "period_locked"; message: string }
> {
  try {
    await assertDayPlannable(ctx.user.userId, input.date);
  } catch (error: unknown) {
    if (error instanceof DayPlanRejectedError) {
      return { ok: false, status: error.reason, message: error.message };
    }
    throw error;
  }

  const microsoftAccessToken = ctx.getMicrosoftAccessToken
    ? await ctx.getMicrosoftAccessToken().catch(() => null)
    : null;

  const plan = await buildDayPlanForUser({
    userId: ctx.user.userId,
    date: input.date,
    microsoftAccessToken,
    polish: false,
    targetMinutesOverride: input.targetMinutesOverride,
    includePatternFill: input.includePatternFill,
    preferredProjectId: input.preferredProjectId,
  });

  return { ok: true, plan };
}

// ─── Tool: get_smart_suggestions ─────────────────────────────────────

const getSmartSuggestionsArgsSchema = z.object({
  date: z.string().optional(),
  project: z.string().optional(),
  targetMinutes: z.number().int().min(15).max(1440).optional(),
  targetDurationText: z.string().optional(),
  includePatternFill: z.boolean().optional(),
});

export const getSmartSuggestionsTool: AgentTool<
  z.infer<typeof getSmartSuggestionsArgsSchema>
> = {
  name: "get_smart_suggestions",
  description:
    "Consulta as sugestões inteligentes de apontamento de um dia (reuniões do Outlook, presença/chamadas do Teams, documentos do Microsoft 365, commits, PRs, work items do Azure DevOps e padrão histórico), já organizadas frente ao que foi lançado e à meta do dia. Use quando o usuário quiser VER ou revisar as sugestões inteligentes antes de lançar.",
  parameters: {
    type: "object",
    properties: {
      date: {
        type: "string",
        description:
          "Dia desejado: YYYY-MM-DD, DD/MM, 'hoje', 'ontem' ou dia da semana ('terça-feira', 'segunda passada'). Padrão: data aberta na tela ou hoje.",
      },
      project: {
        type: "string",
        description:
          "Projeto opcional (nome, código ou ID) para pré-preencher sugestões sem projeto identificado.",
      },
      targetMinutes: {
        type: "integer",
        description:
          "Meta total desejada para o dia em minutos (ex.: 480 para 8h). Padrão: capacidade diária do usuário.",
      },
      targetDurationText: {
        type: "string",
        description:
          "Meta total desejada para o dia em texto (ex.: '8h', '6h30').",
      },
      includePatternFill: {
        type: "boolean",
        description:
          "Quando true (padrão), inclui bloco baseado no padrão do dia da semana se faltar tempo até a meta. Use false para ver apenas sinais concretos.",
      },
    },
  },
  schema: getSmartSuggestionsArgsSchema,
  label: (args) =>
    args.date
      ? `Buscando sugestões inteligentes (${args.date})`
      : "Buscando suas sugestões inteligentes",
  async execute(args, ctx) {
    const resolvedDate = resolveRequestedDate(args.date, ctx);
    if (!resolvedDate.ok) {
      return {
        label: "Data indisponível",
        data: { status: "invalid_date", message: resolvedDate.message },
      };
    }

    const { choice } = await resolveProjectChoice(args.project, ctx);
    const targetMinutesOverride = resolveTargetMinutes(
      args.targetMinutes,
      args.targetDurationText,
    );

    const loaded = await loadPlanSafely(ctx, {
      date: resolvedDate.date,
      targetMinutesOverride,
      includePatternFill: args.includePatternFill ?? true,
      preferredProjectId: choice.project?.id,
    });

    if (!loaded.ok) {
      return {
        label:
          loaded.status === "period_locked"
            ? "Período bloqueado"
            : "Data indisponível",
        data: {
          status: loaded.status,
          date: resolvedDate.date,
          message: loaded.message,
        },
      };
    }

    const { plan } = loaded;
    const { items } = mapPlanItems(plan, {
      choice,
      projectAssignment: "fill_missing",
    });
    const planMinutes = items.reduce((sum, item) => sum + item.minutes, 0);
    const wasScaledDown = items.some(
      (item) => item.estimatedMinutes > item.minutes,
    );
    const weekday = formatWeekdayLabel(plan.date);

    ctx.emitCard({
      kind: "smart_suggestions",
      date: plan.date,
      weekday,
      targetMinutes: plan.targetMinutes,
      existingMinutes: plan.existingMinutes,
      gapMinutes: plan.gapMinutes,
      planMinutes,
      wasScaledDown,
      items,
      warnings: plan.warnings,
      sources: compactSources(plan),
    });

    if (plan.gapMinutes < MIN_GAP_MINUTES) {
      return {
        label: `Dia já completo (${formatDuration(plan.existingMinutes)})`,
        data: {
          status: "day_already_complete",
          ...summarizeForModel(plan, items, planMinutes, wasScaledDown),
          note: "O dia já atingiu a meta informada. Informe o total já registrado.",
        },
      };
    }

    return {
      label:
        items.length > 0
          ? `${items.length} sugestão(ões) encontrada(s) — ${formatDuration(planMinutes)}`
          : "Nenhuma sugestão encontrada",
      data: {
        status: items.length > 0 ? "ok" : "empty",
        ...summarizeForModel(plan, items, planMinutes, wasScaledDown),
        note: "O cartão visual com as sugestões inteligentes já foi exibido ao usuário. Resuma brevemente em 1–2 frases e pergunte se deseja preparar o cadastro.",
      },
    };
  },
};

// ─── Tool: prepare_day_plan ──────────────────────────────────────────

const prepareDayPlanArgsSchema = z.object({
  date: z.string().optional(),
  project: z.string().optional(),
  projectAssignment: z.enum(["fill_missing", "override_all"]).optional(),
  targetMinutes: z.number().int().min(15).max(1440).optional(),
  targetDurationText: z.string().optional(),
  includePatternFill: z.boolean().optional(),
  excludeSources: z.array(sourceKindSchema).max(7).optional(),
  billable: z.boolean().optional(),
});

export const prepareDayPlanTool: AgentTool<
  z.infer<typeof prepareDayPlanArgsSchema>
> = {
  name: "prepare_day_plan",
  description:
    "Pega as sugestões inteligentes de um dia (reuniões, chamadas do Teams, documentos, commits, PRs, work items e padrão histórico), organiza e ajusta proporcionalmente as durações para completar a meta pedida (ex.: 8h na terça-feira, descontando o que já está registrado), aplica o projeto solicitado e exibe um cartão interativo para cadastrar tudo em lote em uma única transação. Use sempre que o usuário pedir para cadastrar, lançar, preencher ou organizar o dia com base nas sugestões inteligentes.",
  parameters: {
    type: "object",
    properties: {
      date: {
        type: "string",
        description:
          "Dia a preencher: YYYY-MM-DD, DD/MM, 'hoje', 'ontem' ou dia da semana ('terça-feira', 'terça passada'). Padrão: data aberta na tela ou hoje.",
      },
      project: {
        type: "string",
        description:
          "Projeto (nome, código ou ID) para atribuir às sugestões. Repasse exatamente como o usuário informou; se o usuário apenas disse 'no projeto' sem nomear, omita este campo.",
      },
      projectAssignment: {
        type: "string",
        enum: ["fill_missing", "override_all"],
        description:
          "'fill_missing' (padrão) mantém o projeto já detectado em commits/PRs/reuniões e usa 'project' nos itens sem projeto e no bloco complementar; 'override_all' aplica 'project' a TODOS os itens do plano (use quando o usuário pedir para cadastrar todas as sugestões em um projeto específico).",
      },
      targetMinutes: {
        type: "integer",
        description:
          "Meta total do dia em minutos (ex.: 480 para 8h). Padrão: capacidade diária do usuário.",
      },
      targetDurationText: {
        type: "string",
        description:
          "Meta total do dia como o usuário escreveu (ex.: '8h', '6h', '7h30').",
      },
      includePatternFill: {
        type: "boolean",
        description:
          "Quando true (padrão), completa o saldo restante até a meta com o padrão histórico/projeto escolhido. Use false quando o usuário pedir apenas os sinais reais sem completar o resto.",
      },
      excludeSources: {
        type: "array",
        items: { type: "string", enum: [...SOURCE_KINDS] },
        description:
          "Fontes a excluir do plano (ex.: ['pattern'] para não completar com padrão, ou ['calendar'] para ignorar reuniões).",
      },
      billable: {
        type: "boolean",
        description: "Sobrescreve faturável em todos os itens (opcional).",
      },
    },
  },
  schema: prepareDayPlanArgsSchema,
  actionKind: "apply_day_plan",
  label: (args) =>
    args.date
      ? `Organizando sugestões inteligentes (${args.date})`
      : "Organizando sugestões inteligentes do dia",
  async execute(args, ctx) {
    const resolvedDate = resolveRequestedDate(args.date, ctx);
    if (!resolvedDate.ok) {
      return {
        label: "Data indisponível",
        data: { status: "invalid_date", message: resolvedDate.message },
      };
    }

    const { choice } = await resolveProjectChoice(args.project, ctx);
    const targetMinutesOverride = resolveTargetMinutes(
      args.targetMinutes,
      args.targetDurationText,
    );

    const loaded = await loadPlanSafely(ctx, {
      date: resolvedDate.date,
      targetMinutesOverride,
      includePatternFill: args.includePatternFill ?? true,
      preferredProjectId: choice.project?.id,
    });

    if (!loaded.ok) {
      return {
        label:
          loaded.status === "period_locked"
            ? "Período bloqueado"
            : "Data indisponível",
        data: {
          status: loaded.status,
          date: resolvedDate.date,
          message: loaded.message,
        },
      };
    }

    const { plan } = loaded;
    const weekday = formatWeekdayLabel(plan.date);

    if (plan.gapMinutes < MIN_GAP_MINUTES) {
      return {
        label: `Dia já completo (${formatDuration(plan.existingMinutes)})`,
        data: {
          status: "day_already_complete",
          date: plan.date,
          weekday,
          dateLabel: formatDayLabel(plan.date),
          alreadyLogged: formatDuration(plan.existingMinutes),
          target: formatDuration(plan.targetMinutes),
          note: `O dia ${formatDayLabel(plan.date)} já tem ${formatDuration(plan.existingMinutes)} registradas (meta ${formatDuration(plan.targetMinutes)}). Nenhum lançamento duplicado foi preparado.`,
        },
      };
    }

    const projectAssignment =
      args.projectAssignment ??
      (args.project?.trim() ? "override_all" : "fill_missing");

    const { items, filledUnassignedCount } = mapPlanItems(plan, {
      choice,
      projectAssignment,
      excludeSources: args.excludeSources,
      billableOverride: args.billable,
    });

    if (items.length === 0) {
      return {
        label: "Nenhuma sugestão para organizar",
        data: {
          status: "empty",
          date: plan.date,
          weekday,
          dateLabel: formatDayLabel(plan.date),
          warnings: plan.warnings,
          sources: compactSources(plan),
          note: "Não havia sugestões elegíveis para este dia (ou todas foram filtradas). Informe os avisos e ofereça registrar manualmente.",
        },
      };
    }

    const planMinutes = items.reduce((sum, item) => sum + item.minutes, 0);
    const wasScaledDown = items.some(
      (item) => item.estimatedMinutes > item.minutes,
    );
    const unresolvedCount = items.filter((item) => !item.projectId).length;
    const onlyPatternItems = items.every((item) => item.source === "pattern");
    const isHoliday = plan.warnings.some((warning) =>
      warning.startsWith("Feriado"),
    );
    const exceedsTarget =
      plan.existingMinutes + planMinutes > plan.targetMinutes;
    const exceedsDayCap = plan.existingMinutes + planMinutes > 24 * 60;

    const actionWarnings: string[] = [...plan.warnings];

    if (choice.usedSingleProjectFallback && choice.project) {
      actionWarnings.unshift(
        `Não reconheci "${choice.unresolvedReference}", então pré-selecionei seu único projeto ativo (${choice.project.name}). Confira antes de registrar.`,
      );
    } else if (choice.unresolvedReference && !choice.project) {
      actionWarnings.unshift(
        `Não localizei o projeto "${choice.unresolvedReference}". Escolha o projeto diretamente no cartão antes de registrar.`,
      );
    } else if (
      choice.autoFilledSingleActive &&
      filledUnassignedCount > 0 &&
      choice.project
    ) {
      actionWarnings.push(
        `${filledUnassignedCount} item(ns) sem projeto na origem foram pré-preenchidos com seu único projeto ativo (${choice.project.name}).`,
      );
    }

    if (onlyPatternItems) {
      actionWarnings.push(
        "Não houve reuniões, commits ou work items detectados neste dia — o plano usa apenas o padrão histórico/projeto escolhido. Revise antes de confirmar.",
      );
    }

    if (exceedsDayCap) {
      actionWarnings.unshift(
        "O total somado ultrapassaria 24 horas no dia. Reduza ou desmarque itens antes de confirmar.",
      );
    } else if (exceedsTarget) {
      actionWarnings.push(
        `As atividades medidas somam ${formatDuration(plan.existingMinutes + planMinutes)}, acima da meta de ${formatDuration(plan.targetMinutes)}. Ajuste ou desmarque algum item se preferir.`,
      );
    }

    if (unresolvedCount > 0) {
      actionWarnings.unshift(
        `${unresolvedCount} item(ns) precisam de um projeto selecionado antes de registrar.`,
      );
    }

    const requiresConfirmation =
      unresolvedCount > 0 ||
      choice.usedSingleProjectFallback ||
      Boolean(choice.unresolvedReference && !choice.project) ||
      (choice.autoFilledSingleActive && filledUnassignedCount > 0) ||
      onlyPatternItems ||
      isHoliday ||
      exceedsTarget ||
      exceedsDayCap;

    const primaryWarning = actionWarnings[0] ?? null;

    ctx.emitAction({
      kind: "apply_day_plan",
      id: randomUUID(),
      date: plan.date,
      weekday,
      targetMinutes: plan.targetMinutes,
      existingMinutes: plan.existingMinutes,
      gapMinutes: plan.gapMinutes,
      planMinutes,
      wasScaledDown,
      items,
      requiresConfirmation,
      warnings: actionWarnings,
      warning: primaryWarning,
      sources: compactSources(plan),
    });

    return {
      label: `Plano preparado — ${items.length} item(ns), ${formatDuration(planMinutes)}`,
      data: {
        status: "awaiting_confirmation",
        requiresConfirmation,
        projectResolved: !choice.unresolvedReference && unresolvedCount === 0,
        usedSingleProjectFallback: choice.usedSingleProjectFallback,
        projectFallbackName: choice.usedSingleProjectFallback
          ? choice.project?.name
          : undefined,
        projectCandidates:
          choice.unresolvedReference && !choice.project
            ? choice.candidates.map((c) => c.name)
            : undefined,
        ...summarizeForModel(plan, items, planMinutes, wasScaledDown),
        actionWarnings,
        note: requiresConfirmation
          ? "O cartão interativo do plano do dia já foi exibido ao usuário (editável por item) e exige confirmação de 1 clique por segurança. Não diga que já foi salvo; escreva 1–2 frases objetivas."
          : "O cartão interativo do plano do dia já foi exibido ao usuário. Em modo Piloto automático sem pendências ele executa sozinho; nos demais modos aguarda confirmação de 1 clique. Escreva 1–2 frases objetivas sem repetir a lista inteira.",
      },
    };
  },
};

export const SMART_SUGGESTIONS_TOOLS = [
  getSmartSuggestionsTool,
  prepareDayPlanTool,
];
