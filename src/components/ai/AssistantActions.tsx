"use client";

import { format, subDays } from "date-fns";
import {
  AlertTriangle,
  Check,
  Clock,
  Edit3,
  Loader2,
  Play,
  Send,
  Sparkles,
  Square,
  X,
  Zap,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ApplyDayPlanCard } from "@/components/ai/operator/ApplyDayPlanCard";
import {
  DeleteTimeEntryCard,
  ExportReportCard,
  NotifyTeamCard,
  TimerToggleCard,
  TimesheetReviewCard,
  UpdateTimeEntryCard,
} from "@/components/ai/operator/OperatorActionCards";
import { OperatorPlanCard } from "@/components/ai/operator/OperatorPlanCard";
import {
  NavigateCard,
  UiCommandCard,
} from "@/components/ai/operator/UiActionCards";
import {
  InlineTokenSlot,
  type TokenAlternativeOption,
  TokenEditChips,
  type TokenSwapRecord,
} from "@/components/ai/TokenAlternatives";
import { DurationInput } from "@/components/time/DurationInput";
import { ProjectCombobox } from "@/components/time/ProjectCombobox";
import { WorkItemCombobox } from "@/components/time/WorkItemCombobox";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAutoRunAction } from "@/hooks/use-auto-run-action";
import { actionKey, markExecuted } from "@/lib/ai/operator/executed-store";
import { logOperatorAction } from "@/lib/ai/operator/executors";
import type { OperatorInputMode } from "@/lib/ai/operator/types";
import type {
  AssistantAction,
  CreateTimeEntryAction,
  StartTimerAction,
  StopTimerAction,
  SubmitTimesheetAction,
} from "@/lib/ai/types";
import {
  dispatchCelebration,
  readCelebration,
} from "@/lib/gamification/celebration-bus";
import {
  dispatchTimeEntriesUpdated,
  dispatchTimerUpdated,
  dispatchTimesheetsUpdated,
} from "@/lib/time-events";
import { formatDuration } from "@/lib/utils";

interface ProjectOption {
  id: string;
  name: string;
  color: string;
  azureProjectId?: string | null;
  members?: { userId: string }[];
}

function resolveTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "America/Sao_Paulo";
  }
}

async function readError(res: Response, fallback: string): Promise<string> {
  const payload = (await res.json().catch(() => null)) as {
    error?: string;
  } | null;
  return payload?.error ?? fallback;
}

// ─── Shared shell (KokonutUI ai-tool-approval surface) ───────────────

function ActionShell({
  title,
  badge,
  warning,
  children,
}: {
  title: string;
  badge?: string;
  warning?: string | null;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl bg-card shadow-[0_1px_3px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.08] dark:bg-neutral-900 dark:shadow-none dark:ring-white/10">
      <header className="flex items-center justify-between gap-2 border-border/50 border-b bg-neutral-50/70 px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
        <h4 className="flex items-center gap-2 font-semibold text-[11px] text-foreground tracking-tight">
          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-orange-500/15 text-orange-600 ring-1 ring-orange-500/25 dark:text-orange-400">
            <Clock className="h-3 w-3" aria-hidden="true" />
          </span>
          {title}
        </h4>
        {badge && (
          <span className="rounded-md bg-orange-500/15 px-2 py-0.5 font-mono font-semibold text-[11px] text-orange-600 tabular-nums dark:text-orange-300">
            {badge}
          </span>
        )}
      </header>

      <div className="p-3.5">
        {warning && (
          <p className="mb-2.5 flex gap-1.5 rounded-xl bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300">
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{warning}</span>
          </p>
        )}

        {children}
      </div>
    </section>
  );
}

function DoneState({ label }: { label: string }) {
  return (
    <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-emerald-500/10 px-2.5 py-1.5 font-semibold text-[11.5px] text-emerald-600 ring-1 ring-emerald-500/20 dark:text-emerald-400">
      <Check className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </p>
  );
}

/** Shown instead of the confirm button when the user delegated the action. */
function AutoRunNotice({ isRunning }: { isRunning: boolean }) {
  return (
    <p className="flex items-center justify-end gap-1.5 pt-2 text-[11px] text-orange-600 dark:text-orange-400">
      <Zap className="h-3 w-3" aria-hidden="true" />
      {isRunning ? "Executando automaticamente…" : "Autorizada por você"}
    </p>
  );
}

// ─── Create time entry (with KokonutUI Token Alternatives) ───────────

type ActiveTokenSlot = "duration" | "project" | "date" | "billable" | null;

const DURATION_PRESETS = [
  { minutes: 30, weight: 0.14 },
  { minutes: 60, weight: 0.28 },
  { minutes: 90, weight: 0.18 },
  { minutes: 120, weight: 0.24 },
  { minutes: 180, weight: 0.1 },
  { minutes: 240, weight: 0.06 },
];

function CreateTimeEntryCard({
  action,
  inputMode,
}: {
  action: CreateTimeEntryAction;
  inputMode: OperatorInputMode;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCreated, setIsCreated] = useState(false);
  const [activeSlot, setActiveSlot] = useState<ActiveTokenSlot>(null);
  /** Distinguishes a delegated run from a clicked one in the audit trail. */
  const wasAutoRef = useRef(false);

  const [description, setDescription] = useState(action.description);
  const [durationMinutes, setDurationMinutes] = useState(
    action.durationMinutes,
  );
  const [projectId, setProjectId] = useState(action.projectId ?? "");
  const [entryDate, setEntryDate] = useState(action.date);
  const [billable, setBillable] = useState(action.billable);
  const [workItem, setWorkItem] = useState<{
    id: number;
    title: string;
  } | null>(
    action.azureWorkItemId
      ? {
          id: action.azureWorkItemId,
          title: action.azureWorkItemTitle ?? "Work Item",
        }
      : null,
  );
  const [projects, setProjects] = useState<ProjectOption[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function loadProjects(): Promise<void> {
      try {
        const res = await fetch("/api/projects");
        if (!res.ok) return;

        const data = (await res.json()) as { projects?: ProjectOption[] };
        if (cancelled || !data.projects) return;

        setProjects(data.projects);
        setProjectId((current) => current || data.projects?.[0]?.id || "");
      } catch (error: unknown) {
        console.error("[CreateTimeEntryCard] loadProjects:", error);
      }
    }

    loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedProject = useMemo(
    () => projects.find((item) => item.id === projectId),
    [projects, projectId],
  );

  const initialProjectName = useMemo(() => {
    if (action.projectName) return action.projectName;
    const found = projects.find((item) => item.id === action.projectId);
    return found?.name ?? "Projeto";
  }, [action.projectId, action.projectName, projects]);

  const projectName =
    selectedProject?.name ?? action.projectName ?? "Selecione um projeto";
  const projectColor = selectedProject?.color ?? action.projectColor ?? null;

  // Missing project is the only blocker we resolve inline.
  const needsProject = !projectId;

  // Token options for KokonutUI inline slot popovers
  const durationOptions = useMemo<TokenAlternativeOption[]>(() => {
    const map = new Map<number, number>();
    map.set(action.durationMinutes, 0.34);
    for (const preset of DURATION_PRESETS) {
      if (!map.has(preset.minutes)) {
        map.set(preset.minutes, preset.weight);
      }
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a - b)
      .map(([mins, weight]) => ({
        id: String(mins),
        label: formatDuration(mins),
        hint: mins === action.durationMinutes ? "sugerido" : `${mins}m`,
        weight,
      }));
  }, [action.durationMinutes]);

  const projectOptions = useMemo<TokenAlternativeOption[]>(() => {
    return projects.slice(0, 8).map((proj, index) => ({
      id: proj.id,
      label: proj.name,
      hint: proj.id === action.projectId ? "sugerido" : undefined,
      weight:
        proj.id === action.projectId
          ? 0.55
          : Math.max(0.1, 0.35 - index * 0.05),
      dotColor: proj.color,
    }));
  }, [projects, action.projectId]);

  const dateOptions = useMemo<TokenAlternativeOption[]>(() => {
    const todayIso = format(new Date(), "yyyy-MM-dd");
    const yesterdayIso = format(subDays(new Date(), 1), "yyyy-MM-dd");
    const list: TokenAlternativeOption[] = [
      {
        id: todayIso,
        label: `Hoje (${todayIso})`,
        hint: todayIso === action.date ? "sugerido" : undefined,
        weight: 0.55,
      },
      {
        id: yesterdayIso,
        label: `Ontem (${yesterdayIso})`,
        hint: yesterdayIso === action.date ? "sugerido" : undefined,
        weight: 0.3,
      },
    ];
    if (action.date !== todayIso && action.date !== yesterdayIso) {
      list.unshift({
        id: action.date,
        label: action.date,
        hint: "sugerido",
        weight: 0.6,
      });
    }
    return list;
  }, [action.date]);

  const billableOptions = useMemo<TokenAlternativeOption[]>(
    () => [
      {
        id: "true",
        label: "faturável",
        hint: action.billable ? "sugerido" : undefined,
        weight: action.billable ? 0.72 : 0.28,
      },
      {
        id: "false",
        label: "não faturável",
        hint: !action.billable ? "sugerido" : undefined,
        weight: !action.billable ? 0.72 : 0.28,
      },
    ],
    [action.billable],
  );

  // Track token swaps for KokonutUI EditChips footer
  const swaps = useMemo<TokenSwapRecord[]>(() => {
    const list: {
      key: string;
      from: string;
      to: string;
      revert: () => void;
    }[] = [];

    if (durationMinutes !== action.durationMinutes) {
      list.push({
        key: "duration",
        from: formatDuration(action.durationMinutes),
        to: formatDuration(durationMinutes),
        revert: () => setDurationMinutes(action.durationMinutes),
      });
    }
    if (action.projectId && projectId && projectId !== action.projectId) {
      list.push({
        key: "project",
        from: initialProjectName,
        to: projectName,
        revert: () => setProjectId(action.projectId ?? ""),
      });
    }
    if (entryDate !== action.date) {
      list.push({
        key: "date",
        from: action.date,
        to: entryDate,
        revert: () => setEntryDate(action.date),
      });
    }
    if (billable !== action.billable) {
      list.push({
        key: "billable",
        from: action.billable ? "faturável" : "não faturável",
        to: billable ? "faturável" : "não faturável",
        revert: () => setBillable(action.billable),
      });
    }
    return list;
  }, [
    action.billable,
    action.date,
    action.durationMinutes,
    action.projectId,
    billable,
    durationMinutes,
    entryDate,
    initialProjectName,
    projectId,
    projectName,
  ]);

  const handleResetAllSwaps = useCallback(() => {
    setDurationMinutes(action.durationMinutes);
    if (action.projectId) setProjectId(action.projectId);
    setEntryDate(action.date);
    setBillable(action.billable);
  }, [action.billable, action.date, action.durationMinutes, action.projectId]);

  async function handleConfirm(event?: React.FormEvent): Promise<void> {
    event?.preventDefault();

    if (!projectId) {
      toast.error("Selecione um projeto para continuar.");
      setIsEditing(true);
      return;
    }

    if (!description.trim()) {
      toast.error("A descrição não pode estar vazia.");
      setIsEditing(true);
      return;
    }

    if (isSubmitting || isCreated) return;

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/time-entries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-timezone": resolveTimeZone(),
        },
        body: JSON.stringify({
          projectId,
          description: description.trim(),
          date: entryDate,
          duration: durationMinutes,
          billable,
          azureWorkItemId: workItem?.id,
          azureWorkItemTitle: workItem?.title,
        }),
      });

      if (!res.ok) {
        throw new Error(await readError(res, "Falha ao registrar as horas."));
      }

      const payload = (await res.json().catch(() => null)) as {
        entry?: { id?: string };
      } | null;

      markExecuted(actionKey(action));
      setIsCreated(true);
      setIsEditing(false);
      setActiveSlot(null);
      dispatchTimeEntriesUpdated();
      dispatchTimesheetsUpdated();
      toast.success(`${formatDuration(durationMinutes)} registradas!`);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "create_time_entry",
        summary: `Registrar ${formatDuration(durationMinutes)} em ${projectName}`,
        status: "executed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: payload?.entry?.id ?? null,
        errorMessage: null,
      });
    } catch (error: unknown) {
      console.error("[CreateTimeEntryCard] handleConfirm:", error);
      const message =
        error instanceof Error ? error.message : "Erro ao registrar horas.";
      toast.error(message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "create_time_entry",
        summary: `Registrar ${formatDuration(durationMinutes)} em ${projectName}`,
        status: "failed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: null,
        errorMessage: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  // A delegated entry only runs once the project is resolved; without one the
  // card still needs a human to pick it.
  const { willAutoRun } = useAutoRunAction(action, () => {
    if (!action.projectId) return;
    wasAutoRef.current = true;
    return handleConfirm();
  });

  return (
    <ActionShell
      title="Confirmar lançamento"
      badge={formatDuration(durationMinutes)}
      warning={action.warning}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isEditing ? (
          <motion.form
            key="edit"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onSubmit={handleConfirm}
            className="space-y-3"
          >
            <div className="space-y-1">
              <label
                htmlFor="tb-entry-project"
                className="block font-medium text-[11px] text-neutral-600 dark:text-neutral-300"
              >
                Projeto <span className="text-orange-500">*</span>
              </label>
              <div id="tb-entry-project">
                <ProjectCombobox
                  projects={projects}
                  value={projectId}
                  onChange={setProjectId}
                  byPassMemberFilter
                  placeholder="Selecione um projeto..."
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tb-entry-workitem"
                className="block font-medium text-[11px] text-neutral-600 dark:text-neutral-300"
              >
                Work Item <span className="text-neutral-500">(opcional)</span>
              </label>
              <div id="tb-entry-workitem">
                <WorkItemCombobox
                  azureProjectRef={selectedProject?.azureProjectId ?? null}
                  value={workItem}
                  onChange={setWorkItem}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tb-entry-duration"
                className="block font-medium text-[11px] text-neutral-600 dark:text-neutral-300"
              >
                Duração <span className="text-orange-500">*</span>
              </label>
              <div id="tb-entry-duration">
                <DurationInput
                  value={durationMinutes}
                  onChange={setDurationMinutes}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tb-entry-description"
                className="block font-medium text-[11px] text-neutral-600 dark:text-neutral-300"
              >
                Descrição <span className="text-orange-500">*</span>
              </label>
              <Textarea
                id="tb-entry-description"
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="resize-none bg-background/80 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsEditing(false)}
                className="h-8 cursor-pointer text-[11px]"
              >
                <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
              >
                {isSubmitting ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Salvar e registrar
              </Button>
            </div>
          </motion.form>
        ) : (
          <motion.div
            key="view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-2.5"
          >
            {/* Interactive Token Sentence (KokonutUI ai-token-alternatives) */}
            <div className="rounded-xl bg-neutral-100/70 p-2.5 text-[12px] text-foreground leading-relaxed dark:bg-white/[0.03]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-medium text-[10px] text-muted-foreground">
                  <Sparkles
                    className="h-2.5 w-2.5 text-orange-500"
                    aria-hidden="true"
                  />
                  Clique nos termos destacados para ajustar rapidamente
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-1 gap-y-1.5">
                <span className="text-muted-foreground">Registrar</span>

                <InlineTokenSlot
                  title="Duração"
                  label={formatDuration(durationMinutes)}
                  options={durationOptions}
                  selectedId={String(durationMinutes)}
                  isModified={durationMinutes !== action.durationMinutes}
                  isOpen={activeSlot === "duration"}
                  disabled={isCreated}
                  mono
                  onToggle={() =>
                    setActiveSlot((prev) =>
                      prev === "duration" ? null : "duration",
                    )
                  }
                  onSelect={(id) => setDurationMinutes(Number(id))}
                  onClose={() => setActiveSlot(null)}
                />

                <span className="text-muted-foreground">em</span>

                <InlineTokenSlot
                  title="Projeto"
                  label={projectName}
                  options={projectOptions}
                  selectedId={projectId}
                  isModified={Boolean(
                    action.projectId &&
                      projectId &&
                      projectId !== action.projectId,
                  )}
                  isOpen={activeSlot === "project"}
                  disabled={isCreated}
                  dotColor={projectColor}
                  onToggle={() =>
                    setActiveSlot((prev) =>
                      prev === "project" ? null : "project",
                    )
                  }
                  onSelect={(id) => setProjectId(id)}
                  onClose={() => setActiveSlot(null)}
                />

                <span className="text-muted-foreground">em</span>

                <InlineTokenSlot
                  title="Data do lançamento"
                  label={entryDate}
                  options={dateOptions}
                  selectedId={entryDate}
                  isModified={entryDate !== action.date}
                  isOpen={activeSlot === "date"}
                  disabled={isCreated}
                  mono
                  onToggle={() =>
                    setActiveSlot((prev) => (prev === "date" ? null : "date"))
                  }
                  onSelect={(id) => setEntryDate(id)}
                  onClose={() => setActiveSlot(null)}
                />

                <span className="text-muted-foreground">como</span>

                <InlineTokenSlot
                  title="Faturamento"
                  label={billable ? "faturável" : "não faturável"}
                  options={billableOptions}
                  selectedId={String(billable)}
                  isModified={billable !== action.billable}
                  isOpen={activeSlot === "billable"}
                  disabled={isCreated}
                  onToggle={() =>
                    setActiveSlot((prev) =>
                      prev === "billable" ? null : "billable",
                    )
                  }
                  onSelect={(id) => setBillable(id === "true")}
                  onClose={() => setActiveSlot(null)}
                />
              </div>

              <p className="mt-2 border-border/60 border-l pl-2.5 text-[11.5px] text-neutral-600 italic leading-relaxed dark:border-white/10 dark:text-neutral-300">
                “{description}”
                {workItem && (
                  <span className="ml-1.5 not-italic font-mono text-[10.5px] text-orange-500">
                    #{workItem.id}
                  </span>
                )}
              </p>
            </div>

            {!isCreated && (
              <TokenEditChips swaps={swaps} onResetAll={handleResetAllSwaps} />
            )}

            {isCreated ? (
              <DoneState label="Registrado com sucesso!" />
            ) : willAutoRun && !needsProject ? (
              <AutoRunNotice isRunning={isSubmitting} />
            ) : (
              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setActiveSlot(null);
                    setIsEditing(true);
                  }}
                  className="h-8 cursor-pointer gap-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Formulário completo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleConfirm()}
                  disabled={isSubmitting || needsProject}
                  aria-busy={isSubmitting}
                  className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
                >
                  {isSubmitting ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Confirmar
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </ActionShell>
  );
}

// ─── Start timer ─────────────────────────────────────────────────────

function StartTimerCard({
  action,
  inputMode,
}: {
  action: StartTimerAction;
  inputMode: OperatorInputMode;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [projectId, setProjectId] = useState(action.projectId ?? "");
  const [billable, setBillable] = useState(action.billable);
  const [activeSlot, setActiveSlot] = useState<"project" | "billable" | null>(
    null,
  );
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const wasAutoRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProjects(): Promise<void> {
      try {
        const res = await fetch("/api/projects");
        if (!res.ok) return;
        const data = (await res.json()) as { projects?: ProjectOption[] };
        if (cancelled || !data.projects) return;
        setProjects(data.projects);
        setProjectId((current) => current || data.projects?.[0]?.id || "");
      } catch (error: unknown) {
        console.error("[StartTimerCard] loadProjects:", error);
      }
    }

    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedProject = useMemo(
    () => projects.find((item) => item.id === projectId),
    [projects, projectId],
  );
  const projectName =
    selectedProject?.name ?? action.projectName ?? "Selecione um projeto";
  const projectColor = selectedProject?.color ?? action.projectColor ?? null;

  const projectOptions = useMemo<TokenAlternativeOption[]>(
    () =>
      projects.slice(0, 8).map((proj, index) => ({
        id: proj.id,
        label: proj.name,
        hint: proj.id === action.projectId ? "sugerido" : undefined,
        weight:
          proj.id === action.projectId
            ? 0.58
            : Math.max(0.1, 0.34 - index * 0.05),
        dotColor: proj.color,
      })),
    [action.projectId, projects],
  );

  const billableOptions = useMemo<TokenAlternativeOption[]>(
    () => [
      {
        id: "true",
        label: "faturável",
        hint: action.billable ? "sugerido" : undefined,
        weight: action.billable ? 0.72 : 0.28,
      },
      {
        id: "false",
        label: "não faturável",
        hint: !action.billable ? "sugerido" : undefined,
        weight: !action.billable ? 0.72 : 0.28,
      },
    ],
    [action.billable],
  );

  const swaps = useMemo<TokenSwapRecord[]>(() => {
    const list: TokenSwapRecord[] = [];
    if (action.projectId && projectId && projectId !== action.projectId) {
      list.push({
        key: "project",
        from: action.projectName ?? "Projeto",
        to: projectName,
        revert: () => setProjectId(action.projectId ?? ""),
      });
    }
    if (billable !== action.billable) {
      list.push({
        key: "billable",
        from: action.billable ? "faturável" : "não faturável",
        to: billable ? "faturável" : "não faturável",
        revert: () => setBillable(action.billable),
      });
    }
    return list;
  }, [
    action.billable,
    action.projectId,
    action.projectName,
    billable,
    projectId,
    projectName,
  ]);

  async function handleStart(): Promise<void> {
    if (!projectId) {
      toast.error("Selecione um projeto antes de iniciar o timer.");
      return;
    }

    if (isSubmitting || isStarted) return;

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/timer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-timezone": resolveTimeZone(),
        },
        body: JSON.stringify({
          projectId,
          description: action.description,
          billable,
          azureWorkItemId: action.azureWorkItemId ?? undefined,
          azureWorkItemTitle: action.azureWorkItemTitle ?? undefined,
        }),
      });

      if (!res.ok) {
        throw new Error(await readError(res, "Falha ao iniciar o timer."));
      }

      markExecuted(actionKey(action));
      setIsStarted(true);
      setActiveSlot(null);
      dispatchTimerUpdated();
      dispatchTimeEntriesUpdated();
      toast.success("Timer iniciado!");

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "start_timer",
        summary: `Iniciar cronômetro em ${projectName}`,
        status: "executed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: null,
        errorMessage: null,
      });
    } catch (error: unknown) {
      console.error("[StartTimerCard] handleStart:", error);
      const message =
        error instanceof Error ? error.message : "Erro ao iniciar o timer.";
      toast.error(message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "start_timer",
        summary: `Iniciar cronômetro em ${projectName}`,
        status: "failed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: null,
        errorMessage: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const { willAutoRun } = useAutoRunAction(action, () => {
    if (!action.projectId) return;
    wasAutoRef.current = true;
    return handleStart();
  });

  return (
    <ActionShell title="Iniciar cronômetro" warning={action.warning}>
      <div className="space-y-2">
        <div className="rounded-xl bg-neutral-100/70 p-2.5 text-[12px] text-foreground leading-relaxed dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-baseline gap-x-1 gap-y-1.5">
            <span className="text-muted-foreground">Cronometrar em</span>
            <InlineTokenSlot
              title="Projeto"
              label={projectName}
              options={projectOptions}
              selectedId={projectId}
              isModified={Boolean(
                action.projectId && projectId && projectId !== action.projectId,
              )}
              isOpen={activeSlot === "project"}
              disabled={isStarted}
              dotColor={projectColor}
              onToggle={() =>
                setActiveSlot((prev) => (prev === "project" ? null : "project"))
              }
              onSelect={(id) => setProjectId(id)}
              onClose={() => setActiveSlot(null)}
            />
            <span className="text-muted-foreground">como</span>
            <InlineTokenSlot
              title="Faturamento"
              label={billable ? "faturável" : "não faturável"}
              options={billableOptions}
              selectedId={String(billable)}
              isModified={billable !== action.billable}
              isOpen={activeSlot === "billable"}
              disabled={isStarted}
              onToggle={() =>
                setActiveSlot((prev) =>
                  prev === "billable" ? null : "billable",
                )
              }
              onSelect={(id) => setBillable(id === "true")}
              onClose={() => setActiveSlot(null)}
            />
          </div>

          {action.description && (
            <p className="mt-1.5 text-[11px] text-neutral-600 italic dark:text-neutral-300">
              “{action.description}”
            </p>
          )}
        </div>

        {!isStarted && (
          <TokenEditChips
            swaps={swaps}
            onResetAll={() => {
              if (action.projectId) setProjectId(action.projectId);
              setBillable(action.billable);
            }}
          />
        )}

        {isStarted ? (
          <DoneState label="Timer em execução!" />
        ) : willAutoRun && action.projectId ? (
          <AutoRunNotice isRunning={isSubmitting} />
        ) : (
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              size="sm"
              onClick={handleStart}
              disabled={isSubmitting || !projectId}
              aria-busy={isSubmitting}
              className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
            >
              {isSubmitting ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Iniciar agora
            </Button>
          </div>
        )}
      </div>
    </ActionShell>
  );
}

// ─── Stop timer ──────────────────────────────────────────────────────

function StopTimerCard({
  action,
  inputMode,
}: {
  action: StopTimerAction;
  inputMode: OperatorInputMode;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const wasAutoRef = useRef(false);

  async function handleStop(): Promise<void> {
    if (isSubmitting || isStopped) return;

    setIsSubmitting(true);

    try {
      const res = await fetch("/api/timer", {
        method: "DELETE",
        headers: { "x-timezone": resolveTimeZone() },
      });

      if (!res.ok) {
        throw new Error(await readError(res, "Falha ao parar o timer."));
      }

      const payload = (await res.json().catch(() => null)) as {
        entry?: { id?: string };
      } | null;

      markExecuted(actionKey(action));
      setIsStopped(true);
      dispatchTimerUpdated();
      dispatchTimeEntriesUpdated();
      dispatchTimesheetsUpdated();
      toast.success("Timer parado e horas registradas!");

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "stop_timer",
        summary: `Parar cronômetro (${formatDuration(action.elapsedMinutes)})`,
        status: "executed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: payload?.entry?.id ?? null,
        errorMessage: null,
      });
    } catch (error: unknown) {
      console.error("[StopTimerCard] handleStop:", error);
      const message =
        error instanceof Error ? error.message : "Erro ao parar o timer.";
      toast.error(message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "stop_timer",
        summary: `Parar cronômetro (${formatDuration(action.elapsedMinutes)})`,
        status: "failed",
        authorization: wasAutoRef.current ? "auto" : "confirmed",
        inputMode,
        resultId: null,
        errorMessage: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const { willAutoRun } = useAutoRunAction(action, () => {
    wasAutoRef.current = true;
    return handleStop();
  });

  return (
    <ActionShell
      title="Parar cronômetro"
      badge={formatDuration(action.elapsedMinutes)}
    >
      <div className="space-y-1.5">
        <p className="truncate font-semibold text-[12px] text-foreground">
          {action.projectName ?? "Projeto"}
        </p>
        {action.description && (
          <p className="text-[11px] text-neutral-600 italic dark:text-neutral-300">
            “{action.description}”
          </p>
        )}

        {isStopped ? (
          <DoneState label="Horas registradas!" />
        ) : willAutoRun ? (
          <AutoRunNotice isRunning={isSubmitting} />
        ) : (
          <div className="flex justify-end pt-2">
            <Button
              type="button"
              size="sm"
              onClick={handleStop}
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
            >
              {isSubmitting ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Parar e registrar
            </Button>
          </div>
        )}
      </div>
    </ActionShell>
  );
}

// ─── Submit timesheet ────────────────────────────────────────────────

function SubmitTimesheetCard({
  action,
  inputMode,
}: {
  action: SubmitTimesheetAction;
  inputMode: OperatorInputMode;
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  // Submitting is outward-facing (it reaches the manager and locks the week),
  // so it always requires this click — never an auto-run.
  async function handleSubmit(): Promise<void> {
    if (isSubmitting || isSubmitted) return;

    setIsSubmitting(true);

    try {
      // Ensures the timesheet row exists before transitioning its status.
      const createRes = await fetch("/api/timesheets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period: action.period, periodType: "weekly" }),
      });

      if (!createRes.ok) {
        throw new Error(
          await readError(createRes, "Falha ao localizar o timesheet."),
        );
      }

      const created = (await createRes.json()) as {
        timesheet?: { id?: string };
      };
      const timesheetId = created.timesheet?.id;

      if (!timesheetId) {
        throw new Error("Timesheet não encontrado para este período.");
      }

      const submitRes = await fetch(`/api/timesheets/${timesheetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit" }),
      });

      if (!submitRes.ok) {
        throw new Error(
          await readError(submitRes, "Falha ao submeter o timesheet."),
        );
      }

      const celebration = readCelebration(
        await submitRes.json().catch(() => null),
      );
      if (celebration) dispatchCelebration(celebration);

      markExecuted(actionKey(action));
      setIsSubmitted(true);
      dispatchTimesheetsUpdated();
      dispatchTimeEntriesUpdated();
      toast.success("Timesheet submetido para aprovação!");

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "submit_timesheet",
        summary: `Submeter timesheet ${action.period}`,
        status: "executed",
        authorization: "confirmed",
        inputMode,
        resultId: timesheetId,
        errorMessage: null,
      });
    } catch (error: unknown) {
      console.error("[SubmitTimesheetCard] handleSubmit:", error);
      const message =
        error instanceof Error
          ? error.message
          : "Erro ao submeter o timesheet.";
      toast.error(message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: "submit_timesheet",
        summary: `Submeter timesheet ${action.period}`,
        status: "failed",
        authorization: "confirmed",
        inputMode,
        resultId: null,
        errorMessage: message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ActionShell
      title="Submeter timesheet"
      badge={formatDuration(action.totalMinutes)}
      warning={action.warning}
    >
      <div className="space-y-1.5">
        <p className="font-semibold text-[12px] text-foreground">
          {action.period}
        </p>
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
          {action.periodLabel} · {action.entryCount} lançamento(s)
        </p>

        {isSubmitted ? (
          <DoneState label="Enviado para aprovação!" />
        ) : (
          <div className="flex justify-end pt-2">
            <Button
              type="button"
              size="sm"
              onClick={handleSubmit}
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
            >
              {isSubmitting ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Confirmar envio
            </Button>
          </div>
        )}
      </div>
    </ActionShell>
  );
}

// ─── Renderer ────────────────────────────────────────────────────────

export interface AssistantActionViewProps {
  action: AssistantAction;
  /** How the originating command arrived, recorded in the operator audit log. */
  inputMode?: OperatorInputMode;
}

export function AssistantActionView({
  action,
  inputMode = "text",
}: AssistantActionViewProps) {
  switch (action.kind) {
    case "create_time_entry":
      return <CreateTimeEntryCard action={action} inputMode={inputMode} />;
    case "apply_day_plan":
      return <ApplyDayPlanCard action={action} inputMode={inputMode} />;
    case "start_timer":
      return <StartTimerCard action={action} inputMode={inputMode} />;
    case "stop_timer":
      return <StopTimerCard action={action} inputMode={inputMode} />;
    case "submit_timesheet":
      return <SubmitTimesheetCard action={action} inputMode={inputMode} />;
    case "update_time_entry":
      return <UpdateTimeEntryCard action={action} inputMode={inputMode} />;
    case "delete_time_entry":
      return <DeleteTimeEntryCard action={action} inputMode={inputMode} />;
    case "pause_timer":
    case "resume_timer":
      return <TimerToggleCard action={action} inputMode={inputMode} />;
    case "approve_timesheet":
    case "reject_timesheet":
      return <TimesheetReviewCard action={action} inputMode={inputMode} />;
    case "export_report":
      return <ExportReportCard action={action} inputMode={inputMode} />;
    case "notify_team":
      return <NotifyTeamCard action={action} inputMode={inputMode} />;
    case "operator_plan":
      return <OperatorPlanCard action={action} inputMode={inputMode} />;
    case "navigate":
      return <NavigateCard action={action} inputMode={inputMode} />;
    case "ui_command":
      return <UiCommandCard action={action} inputMode={inputMode} />;
    default:
      return null;
  }
}
