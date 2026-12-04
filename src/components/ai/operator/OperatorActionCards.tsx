"use client";

/**
 * Single-action confirmation cards for the operator's extended action set.
 *
 * All of them run through the shared `executeAction` dispatcher and record the
 * result in the audit trail, so a lone card and a plan step behave identically.
 */

import {
  AlertTriangle,
  ArrowRight,
  Check,
  Download,
  FileText,
  Loader2,
  Mail,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  InlineTokenSlot,
  type TokenAlternativeOption,
  TokenEditChips,
  type TokenSwapRecord,
} from "@/components/ai/TokenAlternatives";
import { Button } from "@/components/ui/button";
import { useAutoRunAction } from "@/hooks/use-auto-run-action";
import { actionKey, markExecuted } from "@/lib/ai/operator/executed-store";
import {
  ExecutionError,
  executeAction,
  logOperatorAction,
} from "@/lib/ai/operator/executors";
import { describeStep } from "@/lib/ai/operator/plan";
import type { OperatorInputMode } from "@/lib/ai/operator/types";
import type {
  ApproveTimesheetAction,
  ConfirmableAction,
  DeleteTimeEntryAction,
  ExportReportAction,
  NotifyTeamAction,
  PauseTimerAction,
  RejectTimesheetAction,
  ResumeTimerAction,
  UpdateTimeEntryAction,
} from "@/lib/ai/types";
import { cn, formatDuration } from "@/lib/utils";

// ─── Shared shell (KokonutUI ai-tool-approval surface) ───────────────

type Tone = "brand" | "danger" | "info";

const TONE_STYLES: Record<
  Tone,
  {
    shell: string;
    headerIcon: string;
    badge: string;
    button: string;
  }
> = {
  brand: {
    shell: "ring-black/[0.08] dark:ring-white/10",
    headerIcon:
      "bg-orange-500/15 text-orange-600 ring-1 ring-orange-500/25 dark:text-orange-400",
    badge: "bg-orange-500/15 text-orange-600 dark:text-orange-300",
    button: "bg-orange-500 hover:bg-orange-600",
  },
  danger: {
    shell: "ring-red-500/25 dark:ring-red-500/25",
    headerIcon:
      "bg-red-500/15 text-red-600 ring-1 ring-red-500/30 dark:text-red-400",
    badge: "bg-red-500/15 text-red-600 dark:text-red-300",
    button: "bg-red-600 hover:bg-red-700",
  },
  info: {
    shell: "ring-blue-500/20 dark:ring-blue-500/20",
    headerIcon:
      "bg-blue-500/15 text-blue-600 ring-1 ring-blue-500/25 dark:text-blue-400",
    badge: "bg-blue-500/15 text-blue-600 dark:text-blue-300",
    button: "bg-blue-600 hover:bg-blue-700",
  },
};

interface ActionShellProps {
  title: string;
  icon: React.ReactNode;
  tone?: Tone;
  badge?: string;
  warning?: string | null;
  children: React.ReactNode;
}

function ActionShell({
  title,
  icon,
  tone = "brand",
  badge,
  warning,
  children,
}: ActionShellProps) {
  const styles = TONE_STYLES[tone];

  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl bg-card shadow-[0_1px_3px_rgba(0,0,0,0.05)] ring-1 dark:bg-neutral-900 dark:shadow-none",
        styles.shell,
      )}
    >
      <header className="flex items-center justify-between gap-2 border-border/50 border-b bg-neutral-50/70 px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
        <h4 className="flex items-center gap-2 font-semibold text-[11px] text-foreground tracking-tight">
          <span
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded-md",
              styles.headerIcon,
            )}
          >
            {icon}
          </span>
          {title}
        </h4>
        {badge && (
          <span
            className={cn(
              "rounded-md px-2 py-0.5 font-mono font-semibold text-[11px] tabular-nums",
              styles.badge,
            )}
          >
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

/**
 * Confirm/cancel footer shared by every card. Owns the request lifecycle so no
 * individual card re-implements loading, error handling or audit logging.
 */
function useActionExecution(
  action: ConfirmableAction,
  inputMode: OperatorInputMode,
) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);

  /** Distinguishes a delegated run from a clicked one in the audit trail. */
  const wasAutoRef = useRef(false);
  const busyRef = useRef(false);

  async function run(override?: ConfirmableAction): Promise<void> {
    // The ref closes the gap between two calls landing in the same tick, which
    // state alone cannot.
    if (busyRef.current || isDone) return;

    busyRef.current = true;
    const target = override ?? action;
    const authorization = wasAutoRef.current ? "auto" : "confirmed";
    setIsSubmitting(true);

    try {
      const outcome = await executeAction(target);

      markExecuted(actionKey(action));
      setIsDone(true);
      setDoneMessage(outcome.message);
      toast.success(outcome.message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: target.kind,
        summary: describeStep(target).title,
        status: "executed",
        authorization,
        inputMode,
        resultId: outcome.resultId,
        errorMessage: null,
      });
    } catch (error: unknown) {
      const message =
        error instanceof ExecutionError || error instanceof Error
          ? error.message
          : "Não foi possível concluir a ação.";

      console.error(`[OperatorActionCard:${target.kind}]`, error);
      toast.error(message);

      await logOperatorAction({
        planId: null,
        stepIndex: 0,
        kind: target.kind,
        summary: describeStep(target).title,
        status: "failed",
        authorization,
        inputMode,
        resultId: null,
        errorMessage: message,
      });
    } finally {
      busyRef.current = false;
      setIsSubmitting(false);
    }
  }

  const { willAutoRun } = useAutoRunAction(action, () => {
    wasAutoRef.current = true;
    return run();
  });

  return {
    isSubmitting,
    isDone,
    doneMessage,
    isDismissed,
    willAutoRun,
    dismiss: () => setIsDismissed(true),
    run,
  };
}

// ─── KokonutUI HoldToConfirm Button (Destructive Safety) ─────────────

const HOLD_MS = 850;

function HoldToDangerButton({
  label,
  icon,
  disabled,
  isSubmitting,
  onComplete,
}: {
  label: string;
  icon: React.ReactNode;
  disabled?: boolean;
  isSubmitting: boolean;
  onComplete: () => void;
}) {
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const startHold = useCallback(() => {
    if (disabled || isSubmitting) return;
    doneRef.current = false;
    setHolding(true);
    clearTimer();
    timerRef.current = setTimeout(() => {
      doneRef.current = true;
      setHolding(false);
      onComplete();
    }, HOLD_MS);
  }, [clearTimer, disabled, isSubmitting, onComplete]);

  const cancelHold = useCallback(() => {
    if (doneRef.current) return;
    clearTimer();
    setHolding(false);
  }, [clearTimer]);

  const holdLabel = `Segure para ${label.toLowerCase()}`;

  return (
    <button
      type="button"
      disabled={disabled || isSubmitting}
      aria-busy={isSubmitting}
      aria-label={`${holdLabel} (mantenha pressionado)`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        startHold();
      }}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          cancelHold();
        }
      }}
      onBlur={cancelHold}
      className="relative h-8 cursor-pointer select-none overflow-hidden rounded-lg bg-red-500/12 px-3 font-medium text-[11px] text-red-700 ring-1 ring-red-500/30 transition-transform active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/30"
    >
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        {isSubmitting ? (
          <Loader2
            className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          icon
        )}
        <span>{isSubmitting ? "Executando…" : holdLabel}</span>
      </span>

      <span
        aria-hidden="true"
        style={{
          clipPath: holding ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)",
          transition: holding
            ? `clip-path ${HOLD_MS}ms linear`
            : "clip-path 160ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 whitespace-nowrap bg-red-600 px-3 font-medium text-[11px] text-white dark:bg-red-500"
      >
        {icon}
        <span>{holdLabel}</span>
      </span>
    </button>
  );
}

interface ConfirmFooterProps {
  label: string;
  icon: React.ReactNode;
  tone?: Tone;
  disabled?: boolean;
  isSubmitting: boolean;
  /** The user delegated this action, so it runs without the buttons. */
  willAutoRun?: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
}

function ConfirmFooter({
  label,
  icon,
  tone = "brand",
  disabled,
  isSubmitting,
  willAutoRun,
  onConfirm,
  onDismiss,
}: ConfirmFooterProps) {
  // Delegated actions never show a confirm button — the click already happened
  // once, in the settings.
  if (willAutoRun) {
    return (
      <p className="flex items-center justify-end gap-1.5 pt-2 text-[11px] text-orange-600 dark:text-orange-400">
        <Zap className="h-3 w-3" aria-hidden="true" />
        {isSubmitting ? "Executando automaticamente…" : "Autorizada por você"}
      </p>
    );
  }

  return (
    <div className="flex items-center justify-end gap-2 pt-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onDismiss}
        className="h-8 cursor-pointer text-[11px]"
      >
        <X className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
        Cancelar
      </Button>

      {tone === "danger" ? (
        <HoldToDangerButton
          label={label}
          icon={icon}
          disabled={disabled}
          isSubmitting={isSubmitting}
          onComplete={onConfirm}
        />
      ) : (
        <Button
          type="button"
          size="sm"
          onClick={onConfirm}
          disabled={disabled || isSubmitting}
          aria-busy={isSubmitting}
          className={cn(
            "h-8 cursor-pointer gap-1.5 text-[11px] text-white",
            TONE_STYLES[tone].button,
          )}
        >
          {isSubmitting ? (
            <Loader2
              className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            icon
          )}
          {label}
        </Button>
      )}
    </div>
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

function DismissedState() {
  return (
    <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:bg-white/[0.03] dark:text-neutral-400">
      <X className="h-3.5 w-3.5" aria-hidden="true" />
      Ação cancelada — nada foi alterado.
    </p>
  );
}

// ─── Update time entry ───────────────────────────────────────────────

export function UpdateTimeEntryCard({
  action,
  inputMode,
}: {
  action: UpdateTimeEntryAction;
  inputMode: OperatorInputMode;
}) {
  const exec = useActionExecution(action, inputMode);
  if (exec.isDismissed) return <DismissedState />;

  const durationChanged =
    action.current.durationMinutes !== action.next.durationMinutes;
  const descriptionChanged =
    action.current.description !== action.next.description;
  const billableChanged = action.current.billable !== action.next.billable;

  return (
    <ActionShell
      title="Confirmar edição"
      icon={<Pencil className="h-3 w-3" aria-hidden="true" />}
      badge={formatDuration(action.next.durationMinutes)}
      warning={action.warning}
    >
      <div className="space-y-1.5">
        <p className="flex items-center gap-1.5 font-semibold text-[12px] text-foreground">
          <span
            className={cn(
              "h-2.5 w-2.5 shrink-0 rounded-full",
              !action.projectColor && "bg-orange-500",
            )}
            style={
              action.projectColor
                ? { backgroundColor: action.projectColor }
                : undefined
            }
            aria-hidden="true"
          />
          <span className="truncate">{action.projectName ?? "Projeto"}</span>
          <span className="font-mono text-[10px] text-neutral-500">
            {action.date}
          </span>
        </p>

        <dl className="space-y-1 pl-4 text-[11px]">
          {durationChanged && (
            <div className="flex items-center gap-1.5">
              <dt className="text-neutral-500">Duração:</dt>
              <dd className="flex items-center gap-1.5 font-mono">
                <span className="text-neutral-500 line-through">
                  {formatDuration(action.current.durationMinutes)}
                </span>
                <ArrowRight
                  className="h-3 w-3 text-orange-500"
                  aria-hidden="true"
                />
                <span className="font-semibold text-foreground">
                  {formatDuration(action.next.durationMinutes)}
                </span>
              </dd>
            </div>
          )}

          {descriptionChanged && (
            <div>
              <dt className="text-neutral-500">Descrição:</dt>
              <dd className="mt-0.5">
                <span className="block text-neutral-500 line-through">
                  “{action.current.description}”
                </span>
                <span className="block font-medium text-foreground">
                  “{action.next.description}”
                </span>
              </dd>
            </div>
          )}

          {billableChanged && (
            <div className="flex items-center gap-1.5">
              <dt className="text-neutral-500">Faturável:</dt>
              <dd className="font-medium text-foreground">
                {action.current.billable ? "Sim" : "Não"} →{" "}
                {action.next.billable ? "Sim" : "Não"}
              </dd>
            </div>
          )}
        </dl>

        {exec.isDone ? (
          <DoneState label={exec.doneMessage ?? "Lançamento atualizado!"} />
        ) : (
          <ConfirmFooter
            label="Confirmar edição"
            icon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
            isSubmitting={exec.isSubmitting}
            willAutoRun={exec.willAutoRun}
            onConfirm={() => exec.run()}
            onDismiss={exec.dismiss}
          />
        )}
      </div>
    </ActionShell>
  );
}

// ─── Delete time entry ───────────────────────────────────────────────

export function DeleteTimeEntryCard({
  action,
  inputMode,
}: {
  action: DeleteTimeEntryAction;
  inputMode: OperatorInputMode;
}) {
  const exec = useActionExecution(action, inputMode);
  if (exec.isDismissed) return <DismissedState />;

  return (
    <ActionShell
      title="Confirmar exclusão"
      icon={<Trash2 className="h-3 w-3" aria-hidden="true" />}
      tone="danger"
      badge={formatDuration(action.durationMinutes)}
      warning={action.warning}
    >
      <div className="space-y-1.5">
        <p className="flex items-center gap-1.5 font-semibold text-[12px] text-foreground">
          <span
            className={cn(
              "h-2.5 w-2.5 shrink-0 rounded-full",
              !action.projectColor && "bg-red-500",
            )}
            style={
              action.projectColor
                ? { backgroundColor: action.projectColor }
                : undefined
            }
            aria-hidden="true"
          />
          <span className="truncate">{action.projectName ?? "Projeto"}</span>
        </p>

        <p className="pl-4 text-[11px] text-neutral-600 italic dark:text-neutral-300">
          “{action.description}”
        </p>
        <p className="pl-4 font-mono text-[10px] text-neutral-500">
          {action.date}
        </p>

        {exec.isDone ? (
          <DoneState label={exec.doneMessage ?? "Lançamento excluído."} />
        ) : (
          <ConfirmFooter
            label="Excluir"
            icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            tone="danger"
            isSubmitting={exec.isSubmitting}
            willAutoRun={exec.willAutoRun}
            onConfirm={() => exec.run()}
            onDismiss={exec.dismiss}
          />
        )}
      </div>
    </ActionShell>
  );
}

// ─── Pause / resume timer ────────────────────────────────────────────

export function TimerToggleCard({
  action,
  inputMode,
}: {
  action: PauseTimerAction | ResumeTimerAction;
  inputMode: OperatorInputMode;
}) {
  const exec = useActionExecution(action, inputMode);
  if (exec.isDismissed) return <DismissedState />;

  const pausing = action.kind === "pause_timer";

  return (
    <ActionShell
      title={pausing ? "Pausar cronômetro" : "Retomar cronômetro"}
      icon={
        pausing ? (
          <Pause className="h-3 w-3" aria-hidden="true" />
        ) : (
          <Play className="h-3 w-3" aria-hidden="true" />
        )
      }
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

        {exec.isDone ? (
          <DoneState
            label={
              exec.doneMessage ??
              (pausing ? "Cronômetro pausado." : "Cronômetro retomado.")
            }
          />
        ) : (
          <ConfirmFooter
            label={pausing ? "Pausar agora" : "Retomar agora"}
            icon={
              pausing ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            isSubmitting={exec.isSubmitting}
            willAutoRun={exec.willAutoRun}
            onConfirm={() => exec.run()}
            onDismiss={exec.dismiss}
          />
        )}
      </div>
    </ActionShell>
  );
}

// ─── Approve / reject timesheet ──────────────────────────────────────

export function TimesheetReviewCard({
  action,
  inputMode,
}: {
  action: ApproveTimesheetAction | RejectTimesheetAction;
  inputMode: OperatorInputMode;
}) {
  const exec = useActionExecution(action, inputMode);
  if (exec.isDismissed) return <DismissedState />;

  const approving = action.kind === "approve_timesheet";

  return (
    <ActionShell
      title={approving ? "Aprovar timesheet" : "Rejeitar timesheet"}
      icon={
        approving ? (
          <ThumbsUp className="h-3 w-3" aria-hidden="true" />
        ) : (
          <ThumbsDown className="h-3 w-3" aria-hidden="true" />
        )
      }
      tone={approving ? "brand" : "danger"}
      badge={formatDuration(action.totalMinutes)}
      warning={action.warning}
    >
      <div className="space-y-1.5">
        <p className="font-semibold text-[12px] text-foreground">
          {action.userName}
        </p>
        <p className="font-mono text-[11px] text-neutral-500">
          {action.period}
        </p>

        {!approving && (
          <p className="mt-1 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-300">
            <span className="font-semibold">Motivo: </span>
            {action.reason}
          </p>
        )}

        <p className="flex items-center gap-1 pt-1 text-[10px] text-neutral-500">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />O colaborador
          será notificado desta decisão.
        </p>

        {exec.isDone ? (
          <DoneState
            label={
              exec.doneMessage ??
              (approving ? "Timesheet aprovado!" : "Timesheet rejeitado.")
            }
          />
        ) : (
          <ConfirmFooter
            label={approving ? "Aprovar" : "Rejeitar"}
            icon={
              approving ? (
                <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
            tone={approving ? "brand" : "danger"}
            isSubmitting={exec.isSubmitting}
            willAutoRun={exec.willAutoRun}
            onConfirm={() => exec.run()}
            onDismiss={exec.dismiss}
          />
        )}
      </div>
    </ActionShell>
  );
}

// ─── Export report ───────────────────────────────────────────────────

export function ExportReportCard({
  action,
  inputMode,
}: {
  action: ExportReportAction;
  inputMode: OperatorInputMode;
}) {
  const [format, setFormat] = useState(action.format);
  const [reportKind, setReportKind] = useState(action.reportKind);
  const [activeSlot, setActiveSlot] = useState<"format" | "kind" | null>(null);
  const exec = useActionExecution(action, inputMode);

  const formatOptions = useMemo<TokenAlternativeOption[]>(
    () => [
      {
        id: "pdf",
        label: "PDF",
        hint: action.format === "pdf" ? "sugerido" : "documento",
        weight: action.format === "pdf" ? 0.65 : 0.35,
      },
      {
        id: "xlsx",
        label: "Excel (.xlsx)",
        hint: action.format === "xlsx" ? "sugerido" : "planilha",
        weight: action.format === "xlsx" ? 0.65 : 0.35,
      },
    ],
    [action.format],
  );

  const kindOptions = useMemo<TokenAlternativeOption[]>(
    () => [
      {
        id: "summary",
        label: "resumo por projeto",
        hint: action.reportKind === "summary" ? "sugerido" : undefined,
        weight: action.reportKind === "summary" ? 0.62 : 0.38,
      },
      {
        id: "detailed",
        label: "detalhado por lançamento",
        hint: action.reportKind === "detailed" ? "sugerido" : undefined,
        weight: action.reportKind === "detailed" ? 0.62 : 0.38,
      },
    ],
    [action.reportKind],
  );

  const swaps = useMemo<TokenSwapRecord[]>(() => {
    const list: TokenSwapRecord[] = [];
    if (format !== action.format) {
      list.push({
        key: "format",
        from: action.format.toUpperCase(),
        to: format.toUpperCase(),
        revert: () => setFormat(action.format),
      });
    }
    if (reportKind !== action.reportKind) {
      list.push({
        key: "kind",
        from: action.reportKind === "detailed" ? "detalhado" : "resumo",
        to: reportKind === "detailed" ? "detalhado" : "resumo",
        revert: () => setReportKind(action.reportKind),
      });
    }
    return list;
  }, [action.format, action.reportKind, format, reportKind]);

  if (exec.isDismissed) return <DismissedState />;

  const isEmpty = action.entryCount === 0;

  return (
    <ActionShell
      title="Gerar relatório"
      icon={<FileText className="h-3 w-3" aria-hidden="true" />}
      badge={format.toUpperCase()}
      warning={action.warning}
    >
      <div className="space-y-2.5">
        <div>
          <p className="font-semibold text-[12px] text-foreground">
            {action.title}
          </p>
          <p className="font-mono text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
            {action.periodLabel} · {action.entryCount} lançamento(s) ·{" "}
            {formatDuration(action.totalMinutes)}
          </p>
        </div>

        {!exec.isDone && (
          <div className="rounded-xl bg-neutral-100/70 p-2.5 text-[11.5px] text-foreground leading-relaxed dark:bg-white/[0.03]">
            <div className="flex flex-wrap items-baseline gap-x-1 gap-y-1.5">
              <span className="text-muted-foreground">Exportar em</span>
              <InlineTokenSlot
                title="Formato do relatório"
                label={format === "pdf" ? "PDF" : "Excel (.xlsx)"}
                options={formatOptions}
                selectedId={format}
                isModified={format !== action.format}
                isOpen={activeSlot === "format"}
                mono
                onToggle={() =>
                  setActiveSlot((prev) => (prev === "format" ? null : "format"))
                }
                onSelect={(id) => setFormat(id === "xlsx" ? "xlsx" : "pdf")}
                onClose={() => setActiveSlot(null)}
              />
              <span className="text-muted-foreground">no modo</span>
              <InlineTokenSlot
                title="Nível de detalhe"
                label={
                  reportKind === "detailed"
                    ? "detalhado por lançamento"
                    : "resumo por projeto"
                }
                options={kindOptions}
                selectedId={reportKind}
                isModified={reportKind !== action.reportKind}
                isOpen={activeSlot === "kind"}
                onToggle={() =>
                  setActiveSlot((prev) => (prev === "kind" ? null : "kind"))
                }
                onSelect={(id) =>
                  setReportKind(id === "detailed" ? "detailed" : "summary")
                }
                onClose={() => setActiveSlot(null)}
              />
            </div>
          </div>
        )}

        {!exec.isDone && (
          <TokenEditChips
            swaps={swaps}
            onResetAll={() => {
              setFormat(action.format);
              setReportKind(action.reportKind);
            }}
          />
        )}

        {exec.isDone ? (
          <DoneState label={exec.doneMessage ?? "Arquivo gerado!"} />
        ) : (
          <ConfirmFooter
            label="Gerar e baixar"
            icon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            disabled={isEmpty}
            isSubmitting={exec.isSubmitting}
            willAutoRun={exec.willAutoRun}
            onConfirm={() => exec.run({ ...action, format, reportKind })}
            onDismiss={exec.dismiss}
          />
        )}
      </div>
    </ActionShell>
  );
}

// ─── Notify team (KokonutUI ai-send: editable draft + 5s undo window) ─

const VISIBLE_RECIPIENTS = 6;
const UNDO_SEND_SECONDS = 5;

export function NotifyTeamCard({
  action,
  inputMode,
}: {
  action: NotifyTeamAction;
  inputMode: OperatorInputMode;
}) {
  const [showAll, setShowAll] = useState(false);
  const [isEditingDraft, setIsEditingDraft] = useState(false);
  const [subject, setSubject] = useState(action.subject);
  const [message, setMessage] = useState(action.message);
  const [countdownMs, setCountdownMs] = useState<number | null>(null);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const exec = useActionExecution(action, inputMode);

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdownMs(null);
  }, []);

  useEffect(() => clearCountdown, [clearCountdown]);

  const startUndoWindow = useCallback(() => {
    if (countdownTimerRef.current || exec.isSubmitting || exec.isDone) return;
    setIsEditingDraft(false);

    const totalMs = UNDO_SEND_SECONDS * 1000;
    const deadline = Date.now() + totalMs;
    setCountdownMs(totalMs);

    countdownTimerRef.current = setInterval(() => {
      const remaining = Math.max(0, deadline - Date.now());
      setCountdownMs(remaining);
      if (remaining === 0) {
        clearCountdown();
        void exec.run({
          ...action,
          subject: subject.trim() || action.subject,
          message: message.trim() || action.message,
        });
      }
    }, 100);
  }, [action, clearCountdown, exec, message, subject]);

  if (exec.isDismissed) return <DismissedState />;

  const visible = showAll
    ? action.recipients
    : action.recipients.slice(0, VISIBLE_RECIPIENTS);
  const hidden = action.recipients.length - visible.length;
  const isCountingDown = countdownMs !== null;
  const secondsLeft = isCountingDown ? Math.ceil(countdownMs / 1000) : 0;
  const progressRatio = isCountingDown
    ? countdownMs / (UNDO_SEND_SECONDS * 1000)
    : 0;

  return (
    <ActionShell
      title="Enviar notificação"
      icon={<Mail className="h-3 w-3" aria-hidden="true" />}
      tone="info"
      badge={`${action.recipients.length} pessoa(s)`}
      warning={action.warning}
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            {isEditingDraft ? (
              <div className="space-y-1.5">
                <label
                  htmlFor={`notify-subject-${action.projectId ?? "team"}`}
                  className="sr-only"
                >
                  Assunto do e-mail
                </label>
                <input
                  id={`notify-subject-${action.projectId ?? "team"}`}
                  type="text"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  className="w-full rounded-lg border border-blue-500/40 bg-background px-2.5 py-1.5 font-semibold text-[12px] text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>
            ) : (
              <>
                <p className="font-semibold text-[12px] text-foreground">
                  {subject}
                </p>
                {action.projectName && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {action.projectName}
                  </p>
                )}
              </>
            )}
          </div>

          {!exec.isDone && !isCountingDown && !exec.isSubmitting && (
            <button
              type="button"
              onClick={() => setIsEditingDraft((prev) => !prev)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-medium text-[10.5px] text-blue-600 transition-colors hover:bg-blue-500/10 dark:text-blue-400"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>{isEditingDraft ? "Concluir" : "Editar texto"}</span>
            </button>
          )}
        </div>

        {isEditingDraft ? (
          <div>
            <label
              htmlFor={`notify-body-${action.projectId ?? "team"}`}
              className="sr-only"
            >
              Mensagem do e-mail
            </label>
            <textarea
              id={`notify-body-${action.projectId ?? "team"}`}
              rows={4}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              className="w-full resize-none rounded-lg border border-blue-500/40 bg-background px-2.5 py-2 text-[11px] text-foreground leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
          </div>
        ) : (
          <p className="whitespace-pre-wrap rounded-lg bg-background/60 px-2.5 py-2 text-[11px] text-neutral-700 leading-relaxed dark:text-neutral-300">
            {message}
          </p>
        )}

        {action.contextLines.length > 0 && (
          <ul className="space-y-0.5 rounded-lg border border-blue-500/20 bg-blue-500/[0.04] px-2.5 py-1.5">
            {action.contextLines.map((line) => (
              <li
                key={line}
                className="text-[10.5px] text-neutral-600 dark:text-neutral-400"
              >
                {line}
              </li>
            ))}
          </ul>
        )}

        <div>
          <p className="flex items-center gap-1 font-medium text-[10px] text-neutral-500 uppercase tracking-wide dark:text-neutral-400">
            <Users className="h-3 w-3" aria-hidden="true" />
            Destinatários
          </p>
          <p className="mt-1 text-[11px] text-neutral-600 dark:text-neutral-300">
            {visible.map((person) => person.name).join(", ")}
            {hidden > 0 && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="cursor-pointer text-blue-600 underline underline-offset-2 dark:text-blue-400"
                >
                  +{hidden} outros
                </button>
              </>
            )}
          </p>
        </div>

        {exec.isDone ? (
          <DoneState label={exec.doneMessage ?? "Notificação enviada!"} />
        ) : isCountingDown ? (
          <div className="space-y-2 rounded-xl border border-blue-500/30 bg-blue-500/10 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium text-[11.5px] text-blue-700 dark:text-blue-300">
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                Enviando em{" "}
                <span className="font-mono font-semibold tabular-nums">
                  {secondsLeft}s
                </span>
                …
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  clearCountdown();
                  toast.info("Envio cancelado — você ainda pode editar.");
                }}
                className="h-7 cursor-pointer gap-1 border-blue-500/40 bg-background/80 px-2.5 text-[11px] text-foreground hover:bg-background"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Desfazer envio
              </Button>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-blue-500/20">
              <div
                className="h-full origin-left bg-blue-600 transition-transform duration-100 ease-linear dark:bg-blue-400"
                style={{ transform: `scaleX(${progressRatio})` }}
              />
            </div>
          </div>
        ) : (
          <>
            <p className="flex items-center gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              E-mails reais serão enviados após uma janela de{" "}
              {UNDO_SEND_SECONDS}s para desfazer.
            </p>
            <ConfirmFooter
              label="Enviar e-mails"
              icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
              tone="info"
              disabled={!subject.trim() || !message.trim()}
              isSubmitting={exec.isSubmitting}
              willAutoRun={exec.willAutoRun}
              onConfirm={startUndoWindow}
              onDismiss={exec.dismiss}
            />
          </>
        )}
      </div>
    </ActionShell>
  );
}
