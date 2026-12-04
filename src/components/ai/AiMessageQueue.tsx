"use client";

/**
 * Streaming follow-up Message Queue inspired by
 * `kokonutui.com/docs/ai/ai-message-queue` and
 * `elements.ai-sdk.dev/components/queue`.
 *
 * Lets users keep typing while TimeBot is responding: messages stack above the
 * composer where they can be edited, reordered, removed, or promoted to run
 * immediately, then auto-dispatch sequentially when the active stream ends.
 */

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  CornerDownLeft,
  ListOrdered,
  Paperclip,
  Pencil,
  Play,
  X,
} from "lucide-react";
import { useState } from "react";
import { ActionTooltip } from "@/components/ui/tooltip";
import type { ChatAttachmentPayload } from "@/lib/ai/attachments";
import type { OperatorInputMode } from "@/lib/ai/operator/types";
import { cn } from "@/lib/utils";

export interface QueuedChatMessage {
  id: string;
  text: string;
  inputMode: OperatorInputMode;
  attachments: ChatAttachmentPayload[];
}

export interface AiMessageQueueProps {
  items: QueuedChatMessage[];
  onEdit: (id: string, nextText: string) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: "up" | "down") => void;
  onSendNow: (id: string) => void;
  isFullscreen?: boolean;
}

export function AiMessageQueue({
  items,
  onEdit,
  onRemove,
  onMove,
  onSendNow,
  isFullscreen = false,
}: AiMessageQueueProps) {
  const prefersReducedMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  if (items.length === 0) return null;

  function beginEdit(item: QueuedChatMessage): void {
    setEditingId(item.id);
    setDraft(item.text);
  }

  function commitEdit(id: string): void {
    const clean = draft.trim();
    if (clean) onEdit(id, clean);
    setEditingId(null);
    setDraft("");
  }

  return (
    <motion.section
      aria-label="Fila de mensagens pendentes"
      initial={prefersReducedMotion ? undefined : { opacity: 0, y: 6 }}
      animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0, y: 4 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className={cn("shrink-0", isFullscreen ? "px-6 pt-2" : "px-3 pt-1.5")}
    >
      <div
        className={cn(
          "overflow-hidden rounded-2xl border border-orange-500/25 bg-orange-500/[0.05] dark:bg-orange-500/[0.07]",
          isFullscreen && "mx-auto w-full max-w-3xl",
        )}
      >
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left transition-colors hover:bg-orange-500/[0.06]"
        >
          <span className="flex items-center gap-1.5 font-medium text-[11px] text-orange-700 dark:text-orange-300">
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {items.length === 1
                ? "1 mensagem na fila"
                : `${items.length} mensagens na fila`}
            </span>
            <span className="hidden text-[10px] text-orange-600/80 sm:inline dark:text-orange-300/75">
              · será enviada ao concluir a resposta atual
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-3.5 w-3.5 text-orange-600 transition-transform duration-200 dark:text-orange-300",
              isOpen && "rotate-180",
            )}
          />
        </button>

        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.ul
              initial={prefersReducedMotion ? undefined : { opacity: 0 }}
              animate={prefersReducedMotion ? undefined : { opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="max-h-36 divide-y divide-orange-500/15 overflow-y-auto border-orange-500/15 border-t"
            >
              {items.map((item, index) => {
                const isEditing = editingId === item.id;
                return (
                  <li
                    key={item.id}
                    className="group flex items-center gap-2 px-3 py-1.5 text-xs"
                  >
                    <span className="w-4 shrink-0 font-mono text-[10px] text-orange-600/80 tabular-nums dark:text-orange-300/80">
                      {index + 1}.
                    </span>

                    {isEditing ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <label
                          htmlFor={`queue-edit-${item.id}`}
                          className="sr-only"
                        >
                          Editar mensagem na fila
                        </label>
                        <input
                          id={`queue-edit-${item.id}`}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              commitEdit(item.id);
                            }
                            if (event.key === "Escape") {
                              event.preventDefault();
                              setEditingId(null);
                            }
                          }}
                          // biome-ignore lint/a11y/noAutofocus: opens only on explicit user click
                          autoFocus
                          className="h-7 min-w-0 flex-1 rounded-lg border border-orange-500/40 bg-background px-2 text-[11.5px] text-foreground focus:outline-none focus:ring-2 focus:ring-orange-500/25"
                        />
                        <ActionTooltip label="Salvar" side="top">
                          <button
                            type="button"
                            onClick={() => commitEdit(item.id)}
                            aria-label="Salvar mensagem na fila"
                            className="cursor-pointer rounded-md p-1 text-emerald-600 transition-colors hover:bg-emerald-500/10 dark:text-emerald-400"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </ActionTooltip>
                      </div>
                    ) : (
                      <>
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <CornerDownLeft
                            className="h-3 w-3 shrink-0 text-neutral-400"
                            aria-hidden="true"
                          />
                          <span className="truncate text-[11.5px] text-foreground">
                            {item.text || "(Arquivos anexados)"}
                          </span>
                          {item.attachments.length > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-neutral-200/70 px-1.5 py-0.5 font-mono text-[9.5px] text-neutral-600 tabular-nums dark:bg-white/10 dark:text-neutral-300">
                              <Paperclip
                                className="h-2.5 w-2.5"
                                aria-hidden="true"
                              />
                              {item.attachments.length}
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <ActionTooltip
                            label="Enviar agora (interrompe a resposta atual)"
                            side="top"
                          >
                            <button
                              type="button"
                              onClick={() => onSendNow(item.id)}
                              aria-label="Enviar esta mensagem agora"
                              className="cursor-pointer rounded-md p-1 text-orange-600 transition-colors hover:bg-orange-500/15 dark:text-orange-400"
                            >
                              <Play className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </ActionTooltip>

                          {items.length > 1 && (
                            <>
                              <ActionTooltip label="Subir na fila" side="top">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  onClick={() => onMove(item.id, "up")}
                                  aria-label="Subir na fila"
                                  className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-foreground disabled:opacity-30 dark:hover:bg-white/10"
                                >
                                  <ArrowUp
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </button>
                              </ActionTooltip>
                              <ActionTooltip label="Descer na fila" side="top">
                                <button
                                  type="button"
                                  disabled={index === items.length - 1}
                                  onClick={() => onMove(item.id, "down")}
                                  aria-label="Descer na fila"
                                  className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-foreground disabled:opacity-30 dark:hover:bg-white/10"
                                >
                                  <ArrowDown
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </button>
                              </ActionTooltip>
                            </>
                          )}

                          <ActionTooltip label="Editar" side="top">
                            <button
                              type="button"
                              onClick={() => beginEdit(item)}
                              aria-label="Editar mensagem na fila"
                              className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-foreground dark:hover:bg-white/10"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </ActionTooltip>

                          <ActionTooltip label="Remover da fila" side="top">
                            <button
                              type="button"
                              onClick={() => onRemove(item.id)}
                              aria-label="Remover mensagem da fila"
                              className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-red-500/15 hover:text-red-500"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </ActionTooltip>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
