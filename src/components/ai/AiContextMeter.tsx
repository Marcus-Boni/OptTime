"use client";

/**
 * Interactive conversation memory meter inspired by `@kokonutui/ai-context-meter`.
 * Renders its detail popover through a Radix Portal so parent `overflow-hidden`
 * toolbars never clip it, and clearly distinguishes active conversation memory
 * from a chat usage / token quota.
 */

import { Info, Layers, MessageSquarePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ActionTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface ContextSegment {
  id: string;
  label: string;
  detail: string;
  tokens: number;
  color: string;
}

export interface AiContextMeterProps {
  /** Number of messages in the current conversation. */
  messageCount?: number;
  /** Approximate characters across messages currently inside the active window. */
  conversationChars?: number;
  /** Characters currently typed in the composer draft. */
  draftChars?: number;
  /** Sliding window of recent messages sent to the model per turn. */
  historyWindow?: number;
  /** Maximum context budget for the active turn window, in tokens. */
  limit?: number;
  /** Share of the window at which older turns start rolling off (0..1). */
  compactAt?: number;
  /** Displays "Contexto" alongside the percentage when space allows (fullscreen). */
  showLabel?: boolean;
  /** Starts a fresh conversation while keeping the current one in history. */
  onNewThread?: () => void;
  /** Clears/resets the current conversation context. */
  onCompact?: () => void;
  className?: string;
}

/** Eases a number toward its target so counts roll smoothly instead of jumping. */
function useTweened(target: number, duration = 420): number {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  const valueRef = useRef(target);

  useEffect(() => {
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      valueRef.current = target;
      setValue(target);
      return;
    }

    fromRef.current = valueRef.current;
    const start = performance.now();
    let frameId = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      valueRef.current = fromRef.current + (target - fromRef.current) * eased;
      setValue(valueRef.current);
      if (t < 1) {
        frameId = requestAnimationFrame(step);
      }
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [target, duration]);

  return value;
}

function formatTokens(tokens: number): string {
  return tokens >= 1000
    ? `${(tokens / 1000).toFixed(tokens >= 10_000 ? 0 : 1)}k`
    : `${Math.round(tokens)}`;
}

function levelColor(share: number, compactAt: number): string {
  if (share >= compactAt + (1 - compactAt) / 2) {
    return "text-red-600 dark:text-red-400";
  }
  if (share >= compactAt - 0.1) {
    return "text-amber-600 dark:text-amber-400";
  }
  return "text-neutral-600 dark:text-neutral-300";
}

function levelBadgeClass(share: number, compactAt: number): string {
  if (share >= compactAt + (1 - compactAt) / 2) {
    return "bg-red-500/15 text-red-700 dark:text-red-300";
  }
  if (share >= compactAt - 0.1) {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
  }
  return "bg-neutral-100 text-neutral-700 dark:bg-white/10 dark:text-neutral-200";
}

function Ring({ share }: { share: number }) {
  const radius = 6;
  const circumference = 2 * Math.PI * radius;

  return (
    <svg
      aria-hidden="true"
      className="-rotate-90 h-3.5 w-3.5 shrink-0"
      fill="none"
      viewBox="0 0 16 16"
    >
      <circle
        className="stroke-neutral-200 dark:stroke-neutral-700"
        cx="8"
        cy="8"
        r={radius}
        strokeWidth="2"
      />
      <circle
        className="stroke-current"
        cx="8"
        cy="8"
        r={radius}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - Math.min(1, share))}
        strokeLinecap="round"
        strokeWidth="2"
      />
    </svg>
  );
}

export function AiContextMeter({
  messageCount = 0,
  conversationChars = 0,
  draftChars = 0,
  historyWindow = 12,
  limit = 16_000,
  compactAt = 0.8,
  showLabel = false,
  onNewThread,
  onCompact,
  className,
}: AiContextMeterProps) {
  const [open, setOpen] = useState(false);
  const [activeSegment, setActiveSegment] = useState<string | null>(null);

  const activeMessageCount = Math.min(messageCount, historyWindow);
  const historyTokens = Math.min(
    limit - 3200,
    Math.round(conversationChars / 3.6) + activeMessageCount * 45,
  );
  const draftTokens = Math.round(draftChars / 3.6);
  const conversationTokens = historyTokens + draftTokens;

  const segments: ContextSegment[] = [
    {
      id: "system",
      label: "Regras e contexto da conta",
      detail: "Seu perfil, projetos e fuso horário",
      tokens: 1150,
      color: "bg-neutral-400 dark:bg-neutral-500",
    },
    {
      id: "tools",
      label: "Ferramentas do TimeBot",
      detail: "Consultas e ações disponíveis no chat",
      tokens: 1850,
      color: "bg-amber-500 dark:bg-amber-400",
    },
    {
      id: "messages",
      label: "Mensagens desta conversa",
      detail:
        activeMessageCount > 0
          ? `${activeMessageCount} de ${historyWindow} msgs na memória ativa`
          : "Nenhuma mensagem enviada ainda",
      tokens: conversationTokens,
      color: "bg-orange-500 dark:bg-orange-400",
    },
  ];

  const used = segments.reduce((sum, seg) => sum + seg.tokens, 0);
  const free = Math.max(0, limit - used);
  const share = Math.min(1, used / limit);
  const shownShare = useTweened(share);
  const shownUsed = useTweened(used);
  const percent = Math.round(shownShare * 100);

  function handleStartFresh(): void {
    setOpen(false);
    if (onNewThread) {
      onNewThread();
      return;
    }
    onCompact?.();
  }

  function handleClearThread(): void {
    setOpen(false);
    onCompact?.();
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <ActionTooltip
        label="Memória desta conversa — clique para detalhes"
        side="top"
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Memória desta conversa: ${percent}% em uso. Não é limite de uso. Clique para ver detalhes`}
            className={cn(
              "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-2 font-medium text-[11px] outline-none transition-colors duration-150 hover:bg-neutral-200/70 focus-visible:ring-2 focus-visible:ring-orange-500/50 dark:hover:bg-white/10",
              open && "bg-neutral-200/70 dark:bg-white/10",
              levelColor(share, compactAt),
              className,
            )}
          >
            <Ring share={shownShare} />
            {showLabel && (
              <span className="text-neutral-500 dark:text-neutral-400">
                Contexto
              </span>
            )}
            <span className="font-mono font-medium tabular-nums">
              {percent}%
            </span>
          </button>
        </PopoverTrigger>
      </ActionTooltip>

      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={12}
        className="z-[10002] w-[328px] rounded-2xl border border-border/70 bg-popover p-0 text-popover-foreground shadow-2xl dark:border-white/10 dark:bg-neutral-900"
      >
        {/* Header */}
        <div className="px-3.5 pt-3.5 pb-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Layers
                className="h-3.5 w-3.5 text-orange-500 dark:text-orange-400"
                aria-hidden="true"
              />
              <h3 className="font-semibold text-foreground text-xs">
                Memória desta conversa
              </h3>
            </div>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 font-medium font-mono text-[10.5px] tabular-nums",
                levelBadgeClass(share, compactAt),
              )}
            >
              {percent}% em uso
            </span>
          </div>

          {/* Plain-language reassurance */}
          <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-neutral-100/80 px-2.5 py-2 text-[11px] text-neutral-700 leading-relaxed ring-1 ring-black/[0.05] dark:bg-white/[0.04] dark:text-neutral-300 dark:ring-white/[0.07]">
            <Info
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500 dark:text-orange-400"
              aria-hidden="true"
            />
            <p>
              Mostra quanto do contexto ativo do TimeBot está preenchido agora.{" "}
              <strong className="font-semibold text-foreground">
                Não é limite de uso
              </strong>{" "}
              — você pode continuar conversando normalmente.
            </p>
          </div>
        </div>

        {/* Visual bar */}
        <div className="px-3.5 pb-3">
          <div
            className="relative"
            onPointerLeave={() => setActiveSegment(null)}
          >
            <div className="flex h-2 overflow-hidden rounded-full bg-neutral-200/80 dark:bg-white/10">
              {segments.map((segment, index) => (
                <span
                  key={segment.id}
                  onPointerEnter={() => setActiveSegment(segment.id)}
                  className={cn(
                    "h-full transition-opacity duration-200 motion-reduce:transition-none",
                    index > 0 && segment.tokens > 0 && "ml-px",
                    segment.color,
                    activeSegment &&
                      activeSegment !== segment.id &&
                      "opacity-30",
                  )}
                  style={{
                    width: `${Math.min(100, (segment.tokens / limit) * 100)}%`,
                  }}
                />
              ))}
            </div>
            <span
              aria-hidden="true"
              className="-top-1 -bottom-1 absolute w-px bg-neutral-400 dark:bg-neutral-500"
              style={{ left: `${compactAt * 100}%` }}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-neutral-500 dark:text-neutral-400">
            <span className="font-mono tabular-nums">
              ~{formatTokens(shownUsed)} de {formatTokens(limit)} tokens (est.)
            </span>
            <span className="font-mono tabular-nums">
              Janela: {activeMessageCount}/{historyWindow} msgs
            </span>
          </div>
        </div>

        {/* Breakdown */}
        <ul
          aria-label="Composição da memória da conversa"
          className="space-y-0.5 border-border/60 border-t px-3 py-2.5 dark:border-white/[0.08]"
        >
          {segments.map((segment) => (
            <li
              key={segment.id}
              onPointerEnter={() => setActiveSegment(segment.id)}
              onPointerLeave={() => setActiveSegment(null)}
              className={cn(
                "flex items-start gap-2 rounded-lg px-1.5 py-1.5 text-[11px] transition-colors duration-150",
                activeSegment === segment.id &&
                  "bg-neutral-100 dark:bg-white/[0.06]",
              )}
            >
              <span
                className={cn(
                  "mt-1 h-2 w-2 shrink-0 rounded-[3px]",
                  segment.color,
                )}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-neutral-800 leading-tight dark:text-neutral-200">
                  {segment.label}
                </span>
                <span className="block text-[10px] text-neutral-500 dark:text-neutral-400">
                  {segment.detail}
                </span>
              </span>
              <span className="shrink-0 text-right font-mono tabular-nums">
                <span className="block text-neutral-700 dark:text-neutral-300">
                  ~{formatTokens(segment.tokens)}
                </span>
                <span className="block text-[10px] text-neutral-500 dark:text-neutral-400">
                  {((segment.tokens / limit) * 100).toFixed(1)}%
                </span>
              </span>
            </li>
          ))}

          <li className="flex items-center gap-2 px-1.5 py-1 text-[11px]">
            <span
              className="h-2 w-2 shrink-0 rounded-[3px] ring-1 ring-neutral-300 ring-inset dark:ring-neutral-600"
              aria-hidden="true"
            />
            <span className="text-neutral-500 dark:text-neutral-400">
              Espaço livre na janela
            </span>
            <span className="ml-auto font-mono text-neutral-500 tabular-nums dark:text-neutral-400">
              ~{formatTokens(free)}
            </span>
            <span className="w-10 text-right font-mono text-neutral-500 tabular-nums dark:text-neutral-400">
              {((free / limit) * 100).toFixed(1)}%
            </span>
          </li>
        </ul>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 rounded-b-2xl border-border/60 border-t bg-neutral-50/80 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
          <p className="text-[10.5px] text-neutral-500 leading-snug dark:text-neutral-400">
            {messageCount > historyWindow
              ? `Lembrando as últimas ${historyWindow} de ${messageCount} mensagens.`
              : `O TimeBot lembra até ${historyWindow} mensagens; as mais antigas saem automaticamente.`}
          </p>

          {messageCount > 0 && (onNewThread || onCompact) && (
            <div className="flex shrink-0 items-center gap-1">
              {onNewThread && (
                <button
                  type="button"
                  onClick={handleStartFresh}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 font-medium text-[11px] text-white outline-none transition-colors hover:bg-neutral-700 focus-visible:ring-2 focus-visible:ring-orange-500/50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  <MessageSquarePlus className="h-3 w-3" aria-hidden="true" />
                  Nova conversa
                </button>
              )}
              {!onNewThread && onCompact && (
                <button
                  type="button"
                  onClick={handleClearThread}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg bg-neutral-900 px-2.5 font-medium text-[11px] text-white outline-none transition-colors hover:bg-neutral-700 focus-visible:ring-2 focus-visible:ring-orange-500/50 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Limpar conversa
                </button>
              )}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
