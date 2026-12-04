"use client";

/**
 * Reusable AI Token Alternatives primitives inspired by
 * `kokonutui.com/docs/ai/ai-token-alternatives`.
 *
 * Renders inline highlighted slots inside AI proposals; clicking any slot
 * opens a keyboard-navigable popover showing candidate alternatives with
 * probability/confidence fills, and tracks edits in a revertible chip strip.
 */

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, RotateCcw, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface TokenAlternativeOption {
  id: string;
  label: string;
  hint?: string;
  /** Confidence / likelihood weight in [0..1] visualized as a subtle fill bar. */
  weight: number;
  dotColor?: string | null;
}

export interface TokenSwapRecord {
  key: string;
  from: string;
  to: string;
  revert: () => void;
}

export interface TokenSlotPopoverProps {
  title: string;
  options: TokenAlternativeOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

export function TokenSlotPopover({
  title,
  options,
  selectedId,
  onSelect,
  onClose,
}: TokenSlotPopoverProps) {
  const prefersReducedMotion = useReducedMotion();
  const listRef = useRef<HTMLDivElement>(null);
  const [alignRight, setAlignRight] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((item) => item.id === selectedId),
    ),
  );

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.right > window.innerWidth - 16) {
      setAlignRight(true);
    }
  }, []);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent): void {
      const target = event.target as Node | null;
      if (listRef.current && target && !listRef.current.contains(target)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (options.length === 0) return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % options.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + options.length) % options.length);
      } else if (event.key === "Enter") {
        const picked = options[focusedIndex];
        if (picked) {
          event.preventDefault();
          onSelect(picked.id);
          onClose();
        }
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [focusedIndex, onClose, onSelect, options]);

  return (
    <motion.div
      ref={listRef}
      role="listbox"
      aria-label={title}
      initial={
        prefersReducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.97 }
      }
      animate={
        prefersReducedMotion ? undefined : { opacity: 1, y: 0, scale: 1 }
      }
      exit={
        prefersReducedMotion ? undefined : { opacity: 0, y: -3, scale: 0.98 }
      }
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      style={{ transformOrigin: alignRight ? "top right" : "top left" }}
      className={cn(
        "absolute top-full z-40 mt-1.5 w-60 overflow-hidden rounded-xl border border-border/70 bg-popover p-1 text-popover-foreground shadow-xl dark:border-white/15 dark:bg-neutral-900",
        alignRight ? "right-0" : "left-0",
      )}
    >
      <div className="flex items-center justify-between px-2.5 py-1">
        <span className="font-medium text-[10px] text-muted-foreground uppercase tracking-wider">
          {title}
        </span>
        <span className="font-mono text-[9.5px] text-muted-foreground/80">
          alternativas
        </span>
      </div>

      <div className="max-h-52 overflow-y-auto">
        {options.map((option, index) => {
          const isSelected = option.id === selectedId;
          const isFocused = index === focusedIndex;
          const pct = Math.round(option.weight * 100);
          return (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setFocusedIndex(index)}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(option.id);
                onClose();
              }}
              className={cn(
                "group relative flex w-full cursor-pointer items-center gap-2 overflow-hidden rounded-lg px-2.5 py-1.5 text-left text-[12px] transition-colors",
                isSelected
                  ? "bg-orange-500/12 font-medium text-foreground dark:bg-orange-500/20"
                  : isFocused
                    ? "bg-neutral-100 text-foreground dark:bg-white/[0.06]"
                    : "text-foreground/85 hover:bg-neutral-100 dark:hover:bg-white/[0.06]",
              )}
            >
              <span
                aria-hidden="true"
                style={{ width: `${Math.max(8, pct)}%` }}
                className={cn(
                  "pointer-events-none absolute inset-y-0 left-0 transition-opacity",
                  isSelected
                    ? "bg-orange-500/[0.08] dark:bg-orange-400/[0.12]"
                    : "bg-neutral-900/[0.025] opacity-0 group-hover:opacity-100 dark:bg-white/[0.03]",
                )}
              />

              <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                {isSelected ? (
                  <Check
                    className="h-3 w-3 text-orange-500 dark:text-orange-400"
                    aria-hidden="true"
                  />
                ) : option.dotColor !== undefined ? (
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      !option.dotColor && "bg-orange-500",
                    )}
                    style={
                      option.dotColor
                        ? { backgroundColor: option.dotColor }
                        : undefined
                    }
                    aria-hidden="true"
                  />
                ) : null}
              </span>

              <span className="relative min-w-0 flex-1 truncate">
                {option.label}
              </span>

              <span className="relative shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                {option.hint ?? `${pct}%`}
              </span>
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}

export interface InlineTokenSlotProps {
  title: string;
  label: string;
  options: TokenAlternativeOption[];
  selectedId: string;
  isModified: boolean;
  isOpen: boolean;
  disabled?: boolean;
  dotColor?: string | null;
  mono?: boolean;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onClose: () => void;
  className?: string;
}

export function InlineTokenSlot({
  title,
  label,
  options,
  selectedId,
  isModified,
  isOpen,
  disabled = false,
  dotColor,
  mono = false,
  onToggle,
  onSelect,
  onClose,
  className,
}: InlineTokenSlotProps) {
  return (
    <span className="relative inline-block max-w-full">
      <button
        type="button"
        disabled={disabled || options.length === 0}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={onToggle}
        className={cn(
          "inline-flex max-w-[230px] cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 disabled:cursor-default",
          mono ? "font-mono font-semibold tabular-nums" : "font-semibold",
          isModified
            ? "bg-orange-500/15 text-orange-700 underline decoration-2 decoration-orange-500 underline-offset-4 dark:text-orange-300"
            : "bg-background/85 text-foreground underline decoration-dotted decoration-neutral-400 underline-offset-4 hover:bg-orange-500/10 hover:decoration-orange-500 dark:bg-white/[0.06]",
          className,
        )}
      >
        {dotColor !== undefined && (
          <span
            className={cn(
              "h-2 w-2 shrink-0 rounded-full",
              !dotColor && "bg-orange-500",
            )}
            style={dotColor ? { backgroundColor: dotColor } : undefined}
            aria-hidden="true"
          />
        )}
        <span className="truncate">{label}</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <TokenSlotPopover
            title={title}
            options={options}
            selectedId={selectedId}
            onSelect={onSelect}
            onClose={onClose}
          />
        )}
      </AnimatePresence>
    </span>
  );
}

export interface TokenEditChipsProps {
  swaps: TokenSwapRecord[];
  onResetAll?: () => void;
}

export function TokenEditChips({ swaps, onResetAll }: TokenEditChipsProps) {
  if (swaps.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px]">
      {swaps.map((swap) => (
        <button
          key={swap.key}
          type="button"
          onClick={swap.revert}
          title="Clique para desfazer este ajuste"
          className="group inline-flex cursor-pointer items-center gap-1 rounded-md border border-orange-500/25 bg-orange-500/10 px-2 py-0.5 text-orange-700 transition-colors hover:bg-orange-500/15 dark:text-orange-300"
        >
          <span className="text-muted-foreground line-through">
            {swap.from}
          </span>
          <span aria-hidden="true" className="text-muted-foreground">
            →
          </span>
          <span className="font-semibold">{swap.to}</span>
          <X
            className="h-2.5 w-2.5 opacity-60 group-hover:opacity-100"
            aria-hidden="true"
          />
        </button>
      ))}
      {swaps.length > 1 && onResetAll && (
        <button
          type="button"
          onClick={onResetAll}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
          Restaurar
        </button>
      )}
    </div>
  );
}
