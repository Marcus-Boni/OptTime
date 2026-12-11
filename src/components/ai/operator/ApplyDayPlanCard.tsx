"use client";

import {
  AlertTriangle,
  CalendarClock,
  Check,
  ClipboardList,
  FileText,
  FolderKanban,
  GitCommitHorizontal,
  GitPullRequest,
  Loader2,
  type LucideIcon,
  Minus,
  Pencil,
  PhoneCall,
  Plus,
  Repeat2,
  RotateCcw,
  Scale,
  Sparkles,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ProjectCombobox } from "@/components/time/ProjectCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAutoRunAction } from "@/hooks/use-auto-run-action";
import {
  actionKey,
  hasExecuted,
  markExecuted,
} from "@/lib/ai/operator/executed-store";
import { logOperatorAction } from "@/lib/ai/operator/executors";
import type { OperatorInputMode } from "@/lib/ai/operator/types";
import type { ApplyDayPlanAction, DayPlanActionItem } from "@/lib/ai/types";
import {
  dispatchTimeEntriesUpdated,
  dispatchTimesheetsUpdated,
} from "@/lib/time-events";
import { cn, formatDuration } from "@/lib/utils";
import type { ReconstructSourceKind } from "@/types/reconstruct";

const MIN_ITEM_MINUTES = 15;
const MIN_CALL_MINUTES = 1;
const STEP_MINUTES = 15;
const CALL_STEP_MINUTES = 1;
const MAX_DAY_MINUTES = 24 * 60;

interface ProjectOption {
  id: string;
  name: string;
  color: string;
  billable?: boolean;
  members?: { userId: string }[];
}

interface EditablePlanItem extends DayPlanActionItem {
  included: boolean;
}

const SOURCE_META: Record<
  ReconstructSourceKind,
  { label: string; icon: LucideIcon }
> = {
  calendar: { label: "Calendário", icon: CalendarClock },
  teams_attendance: { label: "Teams real", icon: UsersRound },
  teams_call: { label: "Chamada Teams", icon: PhoneCall },
  document: { label: "Documento", icon: FileText },
  pull_request: { label: "Pull Request", icon: GitPullRequest },
  commits: { label: "Commits", icon: GitCommitHorizontal },
  work_item: { label: "Work Item", icon: ClipboardList },
  pattern: { label: "Padrão", icon: Repeat2 },
};

function resolveTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "America/Sao_Paulo";
  }
}

async function readError(res: Response, fallback: string): Promise<string> {
  const payload = (await res.json().catch(() => null)) as {
    error?: unknown;
  } | null;
  return typeof payload?.error === "string" ? payload.error : fallback;
}

function formatDateBr(iso: string): string {
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export interface ApplyDayPlanCardProps {
  action: ApplyDayPlanAction;
  inputMode?: OperatorInputMode;
}

export function ApplyDayPlanCard({
  action,
  inputMode = "text",
}: ApplyDayPlanCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [items, setItems] = useState<EditablePlanItem[]>(() =>
    action.items.map((item) => ({ ...item, included: true })),
  );
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [showBulkProjectBar, setShowBulkProjectBar] = useState(false);
  const [bulkProjectId, setBulkProjectId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isApplied, setIsApplied] = useState(() =>
    hasExecuted(actionKey(action)),
  );
  const [isDismissed, setIsDismissed] = useState(false);
  const [appliedSummary, setAppliedSummary] = useState<{
    count: number;
    totalMinutes: number;
    logId: string | null;
  } | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);
  const [isUndone, setIsUndone] = useState(false);
  const wasAutoRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProjects(): Promise<void> {
      try {
        const res = await fetch("/api/projects");
        if (!res.ok) return;
        const data = (await res.json()) as { projects?: ProjectOption[] };
        if (!cancelled && data.projects) {
          setProjects(data.projects);
        }
      } catch (error: unknown) {
        console.error("[ApplyDayPlanCard] loadProjects:", error);
      }
    }

    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedItems = useMemo(
    () => items.filter((item) => item.included),
    [items],
  );
  const selectedMinutes = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.minutes, 0),
    [selectedItems],
  );
  const estimatedTotal = useMemo(
    () => selectedItems.reduce((sum, item) => sum + item.estimatedMinutes, 0),
    [selectedItems],
  );
  const projectedMinutes = action.existingMinutes + selectedMinutes;
  const targetMinutes = Math.max(action.targetMinutes, 1);
  const projectedPct = Math.min(
    100,
    Math.round((projectedMinutes / targetMinutes) * 100),
  );
  const missingProjectsCount = selectedItems.filter(
    (item) => !item.projectId,
  ).length;
  const hasInvalidDescriptions = selectedItems.some(
    (item) => item.description.trim().length < 3,
  );
  const exceedsDayLimit = projectedMinutes > MAX_DAY_MINUTES;
  const canSubmit =
    selectedItems.length > 0 &&
    missingProjectsCount === 0 &&
    !hasInvalidDescriptions &&
    !exceedsDayLimit;

  const updateItem = useCallback(
    (id: string, patch: Partial<EditablePlanItem>) => {
      setItems((current) =>
        current.map((item) => {
          if (item.id !== id) return item;
          if (patch.projectId !== undefined) {
            const matched = projects.find((p) => p.id === patch.projectId);
            return {
              ...item,
              ...patch,
              projectName: matched?.name ?? item.projectName,
              projectColor: matched?.color ?? item.projectColor,
            };
          }
          return { ...item, ...patch };
        }),
      );
    },
    [projects],
  );

  const handleApplyBulkProject = useCallback(
    (projectId: string, scope: "missing" | "all") => {
      setBulkProjectId(projectId);
      const matched = projects.find((p) => p.id === projectId);
      if (!matched) return;

      setItems((current) =>
        current.map((item) => {
          if (scope === "missing" && item.projectId) return item;
          return {
            ...item,
            projectId: matched.id,
            projectName: matched.name,
            projectColor: matched.color,
          };
        }),
      );
    },
    [projects],
  );

  const handleConfirm = useCallback(async (): Promise<void> => {
    if (isSubmitting || isApplied || isDismissed) return;

    if (selectedItems.length === 0) {
      toast.error("Selecione ao menos um item para registrar.");
      return;
    }

    if (missingProjectsCount > 0) {
      toast.error(
        `Escolha o projeto de ${missingProjectsCount} item(ns) antes de confirmar.`,
      );
      return;
    }

    if (hasInvalidDescriptions) {
      toast.error("Cada lançamento precisa de uma descrição (mín. 3 letras).");
      return;
    }

    if (exceedsDayLimit) {
      toast.error("O total do dia ultrapassaria 24 horas.");
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/time-suggestions/reconstruct/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-timezone": resolveTimeZone(),
        },
        body: JSON.stringify({
          date: action.date,
          items: selectedItems.map((item) => ({
            projectId: item.projectId as string,
            description: item.description.trim(),
            minutes: item.minutes,
            billable: item.billable,
            azureWorkItemId: item.azureWorkItemId ?? null,
            azureWorkItemTitle: item.azureWorkItemTitle ?? null,
            source: item.source,
            ...(item.sourceId ? { sourceId: item.sourceId } : {}),
          })),
        }),
      });

      if (!res.ok) {
        throw new Error(
          await readError(res, "Falha ao registrar as sugestões do dia."),
        );
      }

      const payload = (await res.json()) as {
        created: number;
        entryIds: string[];
        totalMinutes: number;
      };

      markExecuted(actionKey(action));
      setIsApplied(true);
      setEditingItemId(null);
      dispatchTimeEntriesUpdated();
      dispatchTimesheetsUpdated();

      toast.success(
        `${formatDuration(payload.totalMinutes)} registradas em ${payload.created} lançamento(s)!`,
      );

      const logId = await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "apply_day_plan",
        summary: `Aplicar sugestões de ${formatDateBr(action.date)} — ${payload.created} lançamento(s) (${formatDuration(payload.totalMinutes)})`,
        status: "executed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        params: {
          date: action.date,
          entryIds: payload.entryIds,
          totalMinutes: payload.totalMinutes,
          count: payload.created,
        },
        resultId: payload.entryIds[0] ?? null,
        errorMessage: null,
      });

      setAppliedSummary({
        count: payload.created,
        totalMinutes: payload.totalMinutes,
        logId,
      });
    } catch (error: unknown) {
      console.error("[ApplyDayPlanCard] handleConfirm:", error);
      const message =
        error instanceof Error
          ? error.message
          : "Erro ao registrar as sugestões do dia.";
      toast.error(message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "apply_day_plan",
        summary: `Aplicar sugestões de ${formatDateBr(action.date)}`,
        status: "failed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: null,
        errorMessage: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }, [
    action,
    exceedsDayLimit,
    hasInvalidDescriptions,
    inputMode,
    isApplied,
    isDismissed,
    isSubmitting,
    missingProjectsCount,
    selectedItems,
  ]);

  const handleUndo = useCallback(async (): Promise<void> => {
    const logId = appliedSummary?.logId;
    if (!logId || isUndoing || isUndone) return;

    setIsUndoing(true);
    try {
      const res = await fetch(`/api/operator/log/${logId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "undo" }),
      });

      const payload = (await res.json().catch(() => null)) as {
        error?: string;
        removedCount?: number;
      } | null;

      if (!res.ok) {
        throw new Error(payload?.error ?? "Não foi possível desfazer o plano.");
      }

      setIsUndone(true);
      dispatchTimeEntriesUpdated();
      dispatchTimesheetsUpdated();
      toast.success(
        payload?.removedCount && payload.removedCount > 1
          ? `Plano desfeito — ${payload.removedCount} lançamentos removidos.`
          : "Plano desfeito — lançamento removido.",
      );
    } catch (error: unknown) {
      console.error("[ApplyDayPlanCard] handleUndo:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível desfazer o plano.",
      );
    } finally {
      setIsUndoing(false);
    }
  }, [appliedSummary?.logId, isUndoing, isUndone]);

  const canAutoRunSafely = !action.requiresConfirmation && canSubmit;

  const { willAutoRun } = useAutoRunAction(
    action,
    () => {
      wasAutoRef.current = true;
      return handleConfirm();
    },
    canAutoRunSafely,
  );

  if (isDismissed) {
    return (
      <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:bg-white/[0.03] dark:text-neutral-400">
        <X className="h-3.5 w-3.5" aria-hidden="true" />
        Plano de sugestões descartado — nada foi registrado.
      </p>
    );
  }

  return (
    <motion.section
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 8 }}
      animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_3px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.08] dark:bg-neutral-900 dark:shadow-none dark:ring-white/10"
      aria-label={`Plano de sugestões inteligentes de ${formatDateBr(action.date)}`}
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-border/50 border-b bg-neutral-50/70 px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-orange-500/15 text-orange-600 ring-1 ring-orange-500/25 dark:text-orange-400">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h4 className="truncate font-semibold text-[11.5px] text-foreground tracking-tight">
              Sugestões inteligentes ·{" "}
              <span className="capitalize">{action.weekday}</span>
            </h4>
            <p className="truncate text-[10px] text-neutral-500 dark:text-neutral-400">
              {formatDateBr(action.date)} · {selectedItems.length} de{" "}
              {items.length} item(ns)
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-md bg-orange-500/15 px-2 py-0.5 font-mono font-semibold text-[11px] text-orange-600 tabular-nums dark:text-orange-300">
          {formatDuration(selectedMinutes)}
        </span>
      </header>

      <div className="space-y-3 p-3.5">
        {/* Capacity progress summary */}
        <div className="rounded-xl bg-neutral-100/80 px-3 py-2.5 ring-1 ring-black/[0.04] dark:bg-white/[0.03] dark:ring-white/[0.06]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-neutral-600 dark:text-neutral-300">
              Total previsto:{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {formatDuration(projectedMinutes)}
              </strong>{" "}
              de{" "}
              <span className="font-mono tabular-nums">
                {formatDuration(action.targetMinutes)}
              </span>
            </span>
            {action.existingMinutes > 0 && (
              <span className="font-mono text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                já registrado: {formatDuration(action.existingMinutes)}
              </span>
            )}
          </div>
          <div
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200/90 dark:bg-neutral-800"
            role="progressbar"
            aria-valuenow={projectedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Progresso previsto do dia: ${projectedPct}%`}
          >
            <div
              className={cn(
                "h-full rounded-full transition-all duration-300",
                projectedMinutes > action.targetMinutes
                  ? "bg-amber-500"
                  : projectedMinutes >= action.targetMinutes
                    ? "bg-emerald-500"
                    : "bg-orange-500",
              )}
              style={{ width: `${Math.max(projectedPct, 3)}%` }}
            />
          </div>
        </div>

        {/* Proportional scaling notice */}
        {action.wasScaledDown && (
          <p className="flex items-start gap-1.5 rounded-xl bg-neutral-100/80 px-2.5 py-2 text-[10.5px] text-neutral-600 dark:bg-white/[0.04] dark:text-neutral-300">
            <Scale
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500"
              aria-hidden="true"
            />
            <span>
              As estimativas somavam{" "}
              <strong className="font-mono tabular-nums">
                {formatDuration(estimatedTotal)}
              </strong>{" "}
              e foram ajustadas proporcionalmente para caber na meta (reuniões e
              chamadas medidas permanecem intactas).
            </span>
          </p>
        )}

        {/* Warnings */}
        {action.warnings.length > 0 && !isApplied && (
          <ul className="space-y-1.5">
            {action.warnings.slice(0, 3).map((warning) => (
              <li
                key={warning}
                className="flex gap-1.5 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300"
              >
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{warning}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Bulk project picker when any item lacks a project or when opened */}
        {!isApplied && (missingProjectsCount > 0 || showBulkProjectBar) && (
          <div className="space-y-1.5 rounded-xl border border-orange-500/25 bg-orange-500/[0.06] p-2.5 dark:bg-orange-500/10">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`day-plan-bulk-project-${action.id}`}
                className="flex items-center gap-1.5 font-medium text-[11px] text-foreground"
              >
                <FolderKanban
                  className="h-3.5 w-3.5 text-orange-500"
                  aria-hidden="true"
                />
                {missingProjectsCount > 0
                  ? `Definir projeto para ${missingProjectsCount} item(ns) pendente(s)`
                  : "Aplicar um projeto a todos os itens"}
              </label>
              {missingProjectsCount === 0 && (
                <button
                  type="button"
                  onClick={() => setShowBulkProjectBar(false)}
                  aria-label="Fechar seletor em lote"
                  className="cursor-pointer rounded p-0.5 text-neutral-500 hover:text-foreground"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
            <div id={`day-plan-bulk-project-${action.id}`}>
              <ProjectCombobox
                projects={projects}
                value={bulkProjectId}
                onChange={(id) =>
                  handleApplyBulkProject(
                    id,
                    missingProjectsCount > 0 ? "missing" : "all",
                  )
                }
                byPassMemberFilter
                placeholder="Escolha um projeto..."
              />
            </div>
          </div>
        )}

        {/* Items */}
        <ul className="space-y-2">
          {items.map((item) => {
            const meta = SOURCE_META[item.source];
            const SourceIcon = meta.icon;
            const minMinutes =
              item.source === "teams_call"
                ? MIN_CALL_MINUTES
                : MIN_ITEM_MINUTES;
            const stepMinutes =
              item.source === "teams_call" ? CALL_STEP_MINUTES : STEP_MINUTES;
            const isEditing = editingItemId === item.id && !isApplied;

            return (
              <li
                key={item.id}
                className={cn(
                  "rounded-xl border p-2.5 transition-colors",
                  item.included
                    ? "border-border/60 bg-neutral-50/70 dark:border-white/[0.08] dark:bg-white/[0.02]"
                    : "border-border/40 bg-neutral-100/40 opacity-55 dark:border-white/[0.04] dark:bg-white/[0.01]",
                  item.included &&
                    !item.projectId &&
                    "border-amber-500/40 bg-amber-500/[0.05]",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-neutral-200/80 px-2 py-0.5 font-medium text-[9.5px] text-neutral-700 dark:bg-white/[0.08] dark:text-neutral-300"
                      title={item.evidence}
                    >
                      <SourceIcon className="h-2.5 w-2.5" aria-hidden="true" />
                      {meta.label}
                    </span>

                    <span className="flex min-w-0 items-center gap-1 truncate text-[10.5px] text-neutral-600 dark:text-neutral-300">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-orange-500"
                        style={
                          item.projectColor
                            ? { backgroundColor: item.projectColor }
                            : undefined
                        }
                        aria-hidden="true"
                      />
                      <span
                        className={cn(
                          "truncate font-medium",
                          !item.projectId &&
                            "text-amber-700 dark:text-amber-300",
                        )}
                      >
                        {item.projectId ? item.projectName : "Escolher projeto"}
                      </span>
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {!isApplied ? (
                      <div className="flex items-center rounded-lg border border-border/60 bg-background/80 dark:border-white/10">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Reduzir ${stepMinutes} min em ${item.description}`}
                          disabled={
                            isSubmitting ||
                            !item.included ||
                            item.minutes <= minMinutes
                          }
                          onClick={() =>
                            updateItem(item.id, {
                              minutes: Math.max(
                                minMinutes,
                                item.minutes - stepMinutes,
                              ),
                            })
                          }
                          className="h-6 w-6 cursor-pointer"
                        >
                          <Minus className="h-2.5 w-2.5" aria-hidden="true" />
                        </Button>
                        <span className="min-w-11 text-center font-mono font-semibold text-[11px] text-foreground tabular-nums">
                          {formatDuration(item.minutes)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Aumentar ${stepMinutes} min em ${item.description}`}
                          disabled={isSubmitting || !item.included}
                          onClick={() =>
                            updateItem(item.id, {
                              minutes: Math.min(
                                MAX_DAY_MINUTES,
                                item.minutes + stepMinutes,
                              ),
                            })
                          }
                          className="h-6 w-6 cursor-pointer"
                        >
                          <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : (
                      <span className="rounded-md bg-neutral-200/70 px-1.5 py-0.5 font-mono font-semibold text-[11px] text-foreground tabular-nums dark:bg-white/[0.08]">
                        {formatDuration(item.minutes)}
                      </span>
                    )}

                    {!isApplied && (
                      <Switch
                        checked={item.included}
                        disabled={isSubmitting}
                        onCheckedChange={(checked) =>
                          updateItem(item.id, { included: checked })
                        }
                        aria-label={`Incluir ${item.description}`}
                      />
                    )}
                  </div>
                </div>

                {/* Description + optional inline editor */}
                {isEditing ? (
                  <div className="mt-2 space-y-2">
                    <ProjectCombobox
                      projects={projects}
                      value={item.projectId ?? ""}
                      onChange={(projectId) =>
                        updateItem(item.id, { projectId })
                      }
                      byPassMemberFilter
                      placeholder="Selecione um projeto..."
                    />
                    <Input
                      value={item.description}
                      maxLength={500}
                      onChange={(event) =>
                        updateItem(item.id, { description: event.target.value })
                      }
                      aria-label="Editar descrição do lançamento"
                      className="h-8 text-xs"
                    />
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingItemId(null)}
                        className="h-6 cursor-pointer px-2 text-[10.5px]"
                      >
                        Concluir edição
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11.5px] font-medium text-foreground leading-snug">
                        {item.description}
                        {item.azureWorkItemId ? (
                          <span className="ml-1.5 font-mono text-[10px] text-orange-600 dark:text-orange-400">
                            #{item.azureWorkItemId}
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[10px] text-neutral-500 dark:text-neutral-400">
                        {item.evidence}
                        {item.estimatedMinutes !== item.minutes
                          ? ` · est. ${formatDuration(item.estimatedMinutes)}`
                          : ""}
                      </p>
                    </div>
                    {!isApplied && item.included && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => setEditingItemId(item.id)}
                        aria-label={`Editar ${item.description}`}
                        className="h-6 w-6 shrink-0 cursor-pointer text-neutral-400 hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {/* Footer */}
        {isUndone ? (
          <p className="flex items-center gap-1.5 rounded-xl bg-neutral-100 px-2.5 py-1.5 text-[11px] text-neutral-600 dark:bg-white/[0.04] dark:text-neutral-300">
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Plano desfeito — os lançamentos foram removidos.
          </p>
        ) : isApplied ? (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 px-2.5 py-1.5 ring-1 ring-emerald-500/20">
            <p className="flex items-center gap-1.5 font-semibold text-[11.5px] text-emerald-600 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {appliedSummary
                ? `${appliedSummary.count} lançamento(s) registrados (${formatDuration(appliedSummary.totalMinutes)})!`
                : "Sugestões registradas com sucesso!"}
            </p>
            {appliedSummary?.logId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleUndo}
                disabled={isUndoing}
                aria-busy={isUndoing}
                className="h-6 shrink-0 cursor-pointer gap-1 px-2 text-[10.5px] text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
              >
                {isUndoing ? (
                  <Loader2
                    className="h-3 w-3 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                )}
                Desfazer
              </Button>
            )}
          </div>
        ) : willAutoRun && canAutoRunSafely ? (
          <p className="flex items-center justify-end gap-1.5 pt-1 text-[11px] text-orange-600 dark:text-orange-400">
            <Zap className="h-3 w-3" aria-hidden="true" />
            {isSubmitting
              ? "Registrando sugestões automaticamente…"
              : "Autorizada pelo Piloto automático"}
          </p>
        ) : (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {!showBulkProjectBar && missingProjectsCount === 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowBulkProjectBar(true)}
                  className="h-7 cursor-pointer gap-1 px-2 text-[10.5px] text-neutral-500 hover:text-foreground"
                >
                  <FolderKanban className="h-3 w-3" aria-hidden="true" />
                  Trocar projeto de todos
                </Button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsDismissed(true)}
                  disabled={isSubmitting}
                  className="h-8 cursor-pointer text-[11px]"
                >
                  <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Descartar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirm}
                  disabled={isSubmitting || !canSubmit}
                  aria-busy={isSubmitting}
                  className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
                >
                  {isSubmitting ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Confirmar ({formatDuration(selectedMinutes)})
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
}

export default ApplyDayPlanCard;
