"use client";

/**
 * BranchPicker & InlineMessageEditor inspired by
 * `assistant-ui.com/components` (`BranchPicker`) and
 * `kokonutui.com/docs/ai/ai-branches`.
 *
 * Lets users edit any previous user message in place (creating a new branch)
 * and cycle cleanly between saved versions (`< 1 / 2 >`) without losing prior
 * answers.
 */

import { Check, ChevronLeft, ChevronRight, GitBranch, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionTooltip } from "@/components/ui/tooltip";
import type { BranchInfo } from "@/lib/ai/branches";
import { cn } from "@/lib/utils";

export interface BranchPickerProps {
  branch: BranchInfo;
  onPrev: () => void;
  onNext: () => void;
  disabled?: boolean;
  className?: string;
}

export function BranchPicker({
  branch,
  onPrev,
  onNext,
  disabled = false,
  className,
}: BranchPickerProps) {
  return (
    <nav
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border border-border/60 bg-background/80 px-1 py-0.5 text-[10px] text-neutral-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-300",
        className,
      )}
      aria-label={`Versão ${branch.current} de ${branch.total}`}
    >
      <GitBranch
        className="mr-0.5 h-2.5 w-2.5 text-orange-500"
        aria-hidden="true"
      />
      <ActionTooltip label="Versão anterior" side="bottom">
        <button
          type="button"
          disabled={disabled || !branch.canPrev}
          onClick={onPrev}
          aria-label="Versão anterior"
          className="cursor-pointer rounded p-0.5 transition-colors hover:bg-neutral-200/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
        >
          <ChevronLeft className="h-3 w-3" aria-hidden="true" />
        </button>
      </ActionTooltip>

      <span className="px-0.5 font-mono font-medium tabular-nums">
        {branch.current}/{branch.total}
      </span>

      <ActionTooltip label="Próxima versão" side="bottom">
        <button
          type="button"
          disabled={disabled || !branch.canNext}
          onClick={onNext}
          aria-label="Próxima versão"
          className="cursor-pointer rounded p-0.5 transition-colors hover:bg-neutral-200/70 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
        >
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </ActionTooltip>
    </nav>
  );
}

export interface InlineMessageEditorProps {
  initialValue: string;
  onCancel: () => void;
  onSave: (nextContent: string) => void;
}

export function InlineMessageEditor({
  initialValue,
  onCancel,
  onSave,
}: InlineMessageEditorProps) {
  const [draft, setDraft] = useState(initialValue);

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onSave(clean);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full space-y-2 rounded-2xl border border-orange-500/40 bg-card p-2.5 text-foreground dark:bg-neutral-900"
    >
      <label htmlFor="inline-message-edit" className="sr-only">
        Editar mensagem e criar nova ramificação
      </label>
      <textarea
        id="inline-message-edit"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            const clean = draft.trim();
            if (clean) onSave(clean);
          }
        }}
        rows={2}
        maxLength={2000}
        // biome-ignore lint/a11y/noAutofocus: opens only on explicit user click on Edit
        autoFocus
        className="w-full resize-none rounded-lg bg-neutral-100/80 px-2.5 py-2 text-foreground text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-orange-500/40 dark:bg-neutral-950"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1 text-[10px] text-neutral-500 dark:text-neutral-400">
          <GitBranch className="h-3 w-3 text-orange-500" aria-hidden="true" />
          Cria nova ramificação preservando a anterior
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            className="h-7 cursor-pointer px-2 text-[11px]"
          >
            <X className="mr-1 h-3 w-3" aria-hidden="true" />
            Cancelar
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={!draft.trim()}
            className="h-7 cursor-pointer gap-1 bg-orange-500 px-2.5 text-[11px] text-white hover:bg-orange-600"
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            Reenviar
          </Button>
        </div>
      </div>
    </form>
  );
}
