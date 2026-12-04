"use client";

/**
 * Interactive OptionList / Disambiguation Card inspired by
 * `assistant-ui.com/elements/option-list` and `elements.ai-sdk.dev/components/question`.
 *
 * Single-select picks commit immediately on click; multi-select gathers checks
 * and commits on confirm. Once answered, the card folds into an immutable
 * receipt (persisted via executed-store) so scrolling back never exposes stale
 * controls.
 */

import { Check, CircleCheck, ListFilter, Send } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { hasExecuted, markExecuted } from "@/lib/ai/operator/executed-store";
import type { OptionListCard as OptionListCardData } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

function choiceStoreKey(cardId: string): string {
  return `choice:${cardId}`;
}

export interface OptionListCardProps {
  card: OptionListCardData;
  onSelect: (responseText: string) => void;
  disabled?: boolean;
}

export function OptionListCard({
  card,
  onSelect,
  disabled = false,
}: OptionListCardProps) {
  const isMultiple = card.selectionMode === "multiple";
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customText, setCustomText] = useState("");
  const [submittedLabels, setSubmittedLabels] = useState<string[] | null>(() =>
    hasExecuted(choiceStoreKey(card.id)) ? ["Respondido"] : null,
  );

  const isSettled = submittedLabels !== null;

  function commitSelection(labels: string[]): void {
    const cleaned = labels.map((item) => item.trim()).filter(Boolean);
    if (cleaned.length === 0 || isSettled || disabled) return;

    markExecuted(choiceStoreKey(card.id));
    setSubmittedLabels(cleaned);
    onSelect(cleaned.length === 1 ? (cleaned[0] ?? "") : cleaned.join(", "));
  }

  function handleOptionClick(id: string, label: string): void {
    if (isSettled || disabled) return;

    if (!isMultiple) {
      commitSelection([label]);
      return;
    }

    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleSubmitForm(event: React.FormEvent): void {
    event.preventDefault();
    const chosenLabels = card.options
      .filter((option) => selectedIds.includes(option.id))
      .map((option) => option.label);

    if (customText.trim()) {
      chosenLabels.push(customText.trim());
    }

    commitSelection(chosenLabels);
  }

  // Settled immutable receipt
  if (isSettled) {
    return (
      <section
        aria-label={`Escolha confirmada: ${card.prompt}`}
        className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] px-3.5 py-2.5 text-xs dark:bg-emerald-950/20"
      >
        <div className="flex min-w-0 items-center gap-2">
          <CircleCheck
            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="truncate text-[10.5px] text-neutral-500 dark:text-neutral-400">
              {card.prompt}
            </p>
            <p className="truncate font-semibold text-foreground text-xs">
              {submittedLabels.join(" · ")}
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-[10px] text-emerald-700 dark:text-emerald-300">
          Selecionado
        </span>
      </section>
    );
  }

  const canConfirm =
    selectedIds.length > 0 ||
    (Boolean(card.allowCustom) && customText.trim().length > 0);

  return (
    <section
      aria-label={card.prompt}
      className="overflow-hidden rounded-2xl border border-border/70 bg-card dark:border-white/10 dark:bg-neutral-900/90"
    >
      <header className="flex items-start gap-2 border-border/60 border-b bg-neutral-50/70 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-orange-500/12 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400"
          aria-hidden="true"
        >
          <ListFilter className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold font-sora text-foreground text-xs tracking-tight">
            {card.prompt}
          </h4>
          {card.description && (
            <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
              {card.description}
            </p>
          )}
        </div>
      </header>

      <form onSubmit={handleSubmitForm} className="space-y-2 p-3">
        <fieldset className="space-y-1.5">
          <legend className="sr-only">{card.prompt}</legend>
          {card.options.map((option) => {
            const isChecked = selectedIds.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={isChecked}
                disabled={disabled}
                onClick={() => handleOptionClick(option.id, option.label)}
                className={cn(
                  "group flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 disabled:cursor-not-allowed disabled:opacity-50",
                  isChecked
                    ? "border-orange-500/50 bg-orange-500/10 text-foreground"
                    : "border-border/60 bg-neutral-50/60 text-foreground hover:border-orange-500/40 hover:bg-orange-500/[0.06] dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:bg-orange-500/10",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center border transition-colors",
                      isMultiple ? "rounded-[5px]" : "rounded-full",
                      isChecked
                        ? "border-orange-500 bg-orange-500 text-white"
                        : "border-neutral-300 bg-background group-hover:border-orange-500/60 dark:border-neutral-600",
                    )}
                  >
                    {isChecked && <Check className="h-2.5 w-2.5" />}
                  </span>

                  <span className="min-w-0">
                    <span className="block truncate font-medium text-[11.5px] leading-snug">
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="block truncate text-[10.5px] text-neutral-500 dark:text-neutral-400">
                        {option.description}
                      </span>
                    )}
                  </span>
                </span>

                {option.meta && (
                  <span className="shrink-0 rounded-md bg-neutral-200/60 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600 tabular-nums dark:bg-white/[0.06] dark:text-neutral-300">
                    {option.meta}
                  </span>
                )}
              </button>
            );
          })}
        </fieldset>

        {card.allowCustom && (
          <div className="flex items-center gap-2 pt-1">
            <label htmlFor={`choice-custom-${card.id}`} className="sr-only">
              Outra resposta
            </label>
            <input
              id={`choice-custom-${card.id}`}
              type="text"
              value={customText}
              onChange={(event) => setCustomText(event.target.value)}
              disabled={disabled}
              placeholder="Ou digite outra opção…"
              className="h-8 min-w-0 flex-1 rounded-lg border border-border/70 bg-background px-2.5 text-foreground text-xs placeholder:text-neutral-400 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/20 dark:border-white/10 dark:bg-neutral-950"
            />
            {!isMultiple && (
              <Button
                type="submit"
                size="sm"
                disabled={disabled || !customText.trim()}
                className="h-8 cursor-pointer gap-1 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
              >
                <Send className="h-3 w-3" aria-hidden="true" />
                Enviar
              </Button>
            )}
          </div>
        )}

        {isMultiple && (
          <div className="flex items-center justify-between pt-1">
            <span className="font-mono text-[10.5px] text-neutral-500 tabular-nums dark:text-neutral-400">
              {selectedIds.length} selecionada(s)
            </span>
            <Button
              type="submit"
              size="sm"
              disabled={disabled || !canConfirm}
              className="h-8 cursor-pointer gap-1.5 bg-orange-500 text-[11px] text-white hover:bg-orange-600"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Confirmar escolha
            </Button>
          </div>
        )}
      </form>
    </section>
  );
}
