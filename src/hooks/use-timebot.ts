"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QueuedChatMessage } from "@/components/ai/AiMessageQueue";
import type { AppRole } from "@/lib/access-control";
import {
  type ChatAttachmentPayload,
  type MessageAttachmentMeta,
  toAttachmentMeta,
} from "@/lib/ai/attachments";
import {
  type ConversationFork,
  forkConversationAt,
  restoreToCheckpoint,
  switchConversationBranch,
  syncActiveTailIntoForks,
} from "@/lib/ai/branches";
import {
  EXECUTED_STORE_UPDATED_EVENT,
  getExecutedKeys,
  hydrateExecutedKeys,
} from "@/lib/ai/operator/executed-store";
import type { OperatorInputMode } from "@/lib/ai/operator/types";
import type {
  AgentEvent,
  AssistantAction,
  AssistantCard,
  ProviderName,
} from "@/lib/ai/types";
import { useUIStore } from "@/stores/ui.store";

const STORAGE_VERSION = "v3";
const LEGACY_STORAGE_VERSION = "v2";

/** Messages kept per conversation in localStorage and PostgreSQL. */
const MAX_PERSISTED_MESSAGES = 60;
/** Conversations kept in the history list. */
const MAX_THREADS = 20;
/** Turns replayed to the model as context. */
const HISTORY_WINDOW = 12;
/** Delay before flushing the conversation to localStorage. */
const PERSIST_DEBOUNCE_MS = 400;
/** Delay before synchronizing settled conversation state to PostgreSQL. */
const SERVER_SYNC_DEBOUNCE_MS = 650;
export const NEW_THREAD_TITLE = "Nova conversa";

export interface ToolActivityItem {
  id: string;
  name: string;
  label: string;
  status: "running" | "done" | "failed";
  startedAt?: number;
  durationMs?: number;
}

export interface TimeBotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  cards: AssistantCard[];
  actions: AssistantAction[];
  tools: ToolActivityItem[];
  /** Persisted lightweight metadata of attached files (no base64). */
  attachments?: MessageAttachmentMeta[];
  /** Session-only image preview data URLs keyed by attachment id. */
  previewUrls?: Record<string, string>;
  /** Optional thumbs-up / thumbs-down quality signal. */
  feedback?: "up" | "down";
  provider?: ProviderName;
  error?: string;
  /** How the command that produced this turn arrived. Recorded in the audit log. */
  inputMode?: OperatorInputMode;
  createdAt: number;
}

export interface TimeBotThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: TimeBotMessage[];
  /** Session-local branch history keyed by message index (never bloats DB). */
  forks?: Record<string, ConversationFork<TimeBotMessage>>;
}

/** Lightweight projection used by the conversation list. */
export interface TimeBotThreadSummary {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  preview: string;
}

export interface BriefingHighlight {
  id: string;
  tone: "info" | "warning" | "success" | "danger";
  title: string;
  detail: string;
  prompt: string;
}

export interface TimeBotBriefing {
  firstName: string;
  role: AppRole;
  todayMinutes: number;
  weekMinutes: number;
  weekTargetMinutes: number;
  weekStatus: string;
  pendingApprovals: number;
  timer: {
    running: boolean;
    paused: boolean;
    projectName: string | null;
    elapsedMinutes: number;
  };
  highlights: BriefingHighlight[];
  suggestions: string[];
  providerConfigured: boolean;
}

interface PersistedState {
  activeThreadId: string;
  threads: TimeBotThread[];
}

interface UseTimeBotOptions {
  userId?: string;
  activePath?: string;
  enabled: boolean;
}

function storageKey(userId?: string): string {
  return `timebot_chat_${STORAGE_VERSION}_${userId ?? "guest"}`;
}

function legacyStorageKey(userId?: string): string {
  return `timebot_chat_${LEGACY_STORAGE_VERSION}_${userId ?? "guest"}`;
}

function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function createMessage(
  role: TimeBotMessage["role"],
  content: string,
  inputMode: OperatorInputMode = "text",
  attachments?: ChatAttachmentPayload[],
): TimeBotMessage {
  const meta =
    attachments && attachments.length > 0
      ? attachments.map(toAttachmentMeta)
      : undefined;
  const previewUrls =
    attachments && attachments.length > 0
      ? Object.fromEntries(
          attachments
            .filter(
              (item) => item.kind === "image" && Boolean(item.imageDataUrl),
            )
            .map((item) => [item.id, item.imageDataUrl as string]),
        )
      : undefined;

  return {
    id: createId(),
    role,
    content,
    cards: [],
    actions: [],
    tools: [],
    ...(meta ? { attachments: meta } : {}),
    ...(previewUrls && Object.keys(previewUrls).length > 0
      ? { previewUrls }
      : {}),
    inputMode,
    createdAt: Date.now(),
  };
}

function createThread(messages: TimeBotMessage[] = []): TimeBotThread {
  const now = Date.now();

  return {
    id: createId(),
    title: NEW_THREAD_TITLE,
    createdAt: now,
    updatedAt: now,
    messages,
  };
}

/** Derive a readable conversation title from the first thing the user asked. */
function deriveTitle(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length === 0) return NEW_THREAD_TITLE;

  return clean.length > 48 ? `${clean.slice(0, 48).trimEnd()}…` : clean;
}

function normalizeMessage(message: TimeBotMessage): TimeBotMessage {
  const { previewUrls: _ephemeral, ...rest } = message;
  return {
    ...rest,
    cards: rest.cards ?? [],
    actions: rest.actions ?? [],
    // Tool activity and local preview URLs are transient — they never survive a reload.
    tools: [],
  };
}

function resolveTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "America/Sao_Paulo";
  }
}

/** Read v3 state, falling back to the single-conversation v2 layout. */
function readPersistedState(userId?: string): PersistedState | null {
  try {
    const raw = localStorage.getItem(storageKey(userId));

    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;

      if (Array.isArray(parsed.threads) && parsed.threads.length > 0) {
        const threads = parsed.threads.map((thread) => ({
          ...thread,
          messages: (thread.messages ?? []).map(normalizeMessage),
        }));

        const activeThreadId =
          threads.find((thread) => thread.id === parsed.activeThreadId)?.id ??
          threads[0]?.id ??
          "";

        return { activeThreadId, threads };
      }
    }

    const legacyRaw = localStorage.getItem(legacyStorageKey(userId));
    if (!legacyRaw) return null;

    const legacyMessages = JSON.parse(legacyRaw) as TimeBotMessage[];
    if (!Array.isArray(legacyMessages) || legacyMessages.length === 0) {
      return null;
    }

    const migrated = createThread(legacyMessages.map(normalizeMessage));
    const firstUserMessage = legacyMessages.find(
      (message) => message.role === "user",
    );
    if (firstUserMessage) {
      migrated.title = deriveTitle(firstUserMessage.content);
    }

    return { activeThreadId: migrated.id, threads: [migrated] };
  } catch (error: unknown) {
    console.error("[useTimeBot] restore history:", error);
    return null;
  }
}

function normalizeThread(thread: TimeBotThread): TimeBotThread {
  return {
    id: thread.id,
    title: thread.title || NEW_THREAD_TITLE,
    createdAt: thread.createdAt || Date.now(),
    updatedAt: thread.updatedAt || Date.now(),
    messages: (thread.messages ?? [])
      .slice(-MAX_PERSISTED_MESSAGES)
      .map(normalizeMessage),
  };
}

/**
 * Merges local (localStorage / in-flight) threads with remote PostgreSQL
 * threads. Any non-empty local conversation that does not yet exist on the
 * server (or has newer messages) is flagged so the caller can complete the
 * localStorage -> database migration automatically.
 */
function mergeLocalAndRemoteThreads(
  localThreads: TimeBotThread[],
  remoteThreads: TimeBotThread[],
): { merged: TimeBotThread[]; hasUnsyncedLocal: boolean } {
  const byId = new Map<string, TimeBotThread>();
  for (const remote of remoteThreads) {
    const normalized = normalizeThread(remote);
    byId.set(normalized.id, normalized);
  }

  let hasUnsyncedLocal = false;

  for (const local of localThreads) {
    const normalized = normalizeThread(local);
    const existing = byId.get(normalized.id);

    if (!existing) {
      if (normalized.messages.length > 0) {
        byId.set(normalized.id, normalized);
        hasUnsyncedLocal = true;
      }
      continue;
    }

    if (
      normalized.messages.length > existing.messages.length ||
      (normalized.messages.length === existing.messages.length &&
        normalized.updatedAt > existing.updatedAt) ||
      (normalized.title !== existing.title &&
        normalized.updatedAt >= existing.updatedAt)
    ) {
      byId.set(normalized.id, normalized);
      hasUnsyncedLocal = true;
    }
  }

  const merged = [...byId.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_THREADS);

  if (merged.length === 0) {
    const fallback = localThreads[0]
      ? normalizeThread(localThreads[0])
      : createThread();
    return { merged: [fallback], hasUnsyncedLocal: false };
  }

  return { merged, hasUnsyncedLocal };
}

function buildSyncSignature(
  activeThreadId: string,
  threads: TimeBotThread[],
  executedKeys: string[],
): string {
  const threadPart = threads
    .map(
      (t) =>
        `${t.id}:${t.title}:${t.updatedAt}:${t.messages.length}:${t.messages[t.messages.length - 1]?.content.length ?? 0}`,
    )
    .join("|");
  return `${activeThreadId}::${threadPart}::${executedKeys.length}`;
}

/**
 * Conversation state for the TimeBot assistant: streaming, tool activity,
 * proactive briefing and a multi-conversation history persisted in PostgreSQL
 * with a local write-through cache for instant hydration.
 */
export function useTimeBot({ userId, activePath, enabled }: UseTimeBotOptions) {
  const [threads, setThreads] = useState<TimeBotThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [briefing, setBriefing] = useState<TimeBotBriefing | null>(null);
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [serverHydratedUser, setServerHydratedUser] = useState<string | null>(
    null,
  );
  const [executedKeys, setExecutedKeys] = useState<string[]>(() =>
    getExecutedKeys(),
  );
  const [queuedMessages, setQueuedMessages] = useState<QueuedChatMessage[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const lastUserMessageRef = useRef<string>("");
  const threadsRef = useRef<TimeBotThread[]>([]);
  const activeThreadIdRef = useRef<string>("");
  const isStreamingRef = useRef(false);
  const queuedMessagesRef = useRef<QueuedChatMessage[]>([]);
  const drainQueueRef = useRef<() => void>(() => {});
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const serverHydratedUserRef = useRef<string | null>(null);
  const serverHadThreadsRef = useRef(false);
  const lastSyncedSignatureRef = useRef<string>("");

  // Mirrors for the async streaming loop, which must never read stale state.
  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  useEffect(() => {
    queuedMessagesRef.current = queuedMessages;
  }, [queuedMessages]);

  // Listen to operator executed-store updates so executed action keys sync to DB.
  useEffect(() => {
    if (typeof window === "undefined") return;

    function handleExecutedUpdate() {
      setExecutedKeys(getExecutedKeys());
    }

    window.addEventListener(EXECUTED_STORE_UPDATED_EVENT, handleExecutedUpdate);
    return () => {
      window.removeEventListener(
        EXECUTED_STORE_UPDATED_EVENT,
        handleExecutedUpdate,
      );
    };
  }, []);

  // Restore persisted conversations immediately from localStorage once the user id is known.
  useEffect(() => {
    const restored = readPersistedState(userId);
    const initial = restored ?? {
      threads: [createThread()],
      activeThreadId: "",
    };

    const fallbackId = initial.threads[0]?.id ?? "";
    const nextActiveId = initial.activeThreadId || fallbackId;

    // The mirrors are written here as well as in their own effects. A sibling
    // effect in this very commit — the voice hand-off drains one — would
    // otherwise call `send` while the refs still hold the pre-restore values
    // and the resulting messages would be written to a thread that does not
    // exist, leaving the panel silent.
    threadsRef.current = initial.threads;
    activeThreadIdRef.current = nextActiveId;

    setThreads(initial.threads);
    setActiveThreadId(nextActiveId);
    setHydrated(true);
  }, [userId]);

  // Hydrate from PostgreSQL and automatically migrate any unsynced localStorage threads.
  useEffect(() => {
    if (!hydrated || !userId || !enabled) return;
    if (serverHydratedUserRef.current === userId) return;

    let cancelled = false;

    async function hydrateFromServer(currentUserId: string): Promise<void> {
      try {
        const res = await fetch("/api/ai/threads");
        if (!res.ok) {
          serverHydratedUserRef.current = currentUserId;
          return;
        }

        const data = (await res.json()) as {
          activeThreadId?: string;
          threads?: TimeBotThread[];
          executedKeys?: string[];
        };
        if (cancelled) return;

        if (Array.isArray(data.executedKeys) && data.executedKeys.length > 0) {
          hydrateExecutedKeys(data.executedKeys);
          setExecutedKeys(getExecutedKeys());
        }

        const remoteThreads = Array.isArray(data.threads) ? data.threads : [];
        serverHadThreadsRef.current = remoteThreads.length > 0;
        serverHydratedUserRef.current = currentUserId;

        if (remoteThreads.length === 0) {
          lastSyncedSignatureRef.current = "";
          setServerHydratedUser(currentUserId);
          return;
        }

        const currentLocal = threadsRef.current;
        const { merged, hasUnsyncedLocal } = mergeLocalAndRemoteThreads(
          currentLocal,
          remoteThreads,
        );

        const activeLocal = currentLocal.find(
          (t) => t.id === activeThreadIdRef.current,
        );
        const keepLocalActive =
          isStreamingRef.current ||
          Boolean(activeLocal && activeLocal.messages.length > 0);

        const nextActiveId =
          (keepLocalActive &&
            merged.find((t) => t.id === activeThreadIdRef.current)?.id) ||
          merged.find((t) => t.id === data.activeThreadId)?.id ||
          merged[0]?.id ||
          "";

        threadsRef.current = merged;
        activeThreadIdRef.current = nextActiveId;

        if (!hasUnsyncedLocal) {
          lastSyncedSignatureRef.current = buildSyncSignature(
            nextActiveId,
            merged,
            getExecutedKeys(),
          );
        } else {
          // Force immediate sync effect so localStorage conversations migrate to PostgreSQL.
          lastSyncedSignatureRef.current = "";
        }

        setThreads(merged);
        setActiveThreadId(nextActiveId);
        setServerHydratedUser(currentUserId);
      } catch (error: unknown) {
        if (!cancelled) {
          serverHydratedUserRef.current = currentUserId;
          setServerHydratedUser(currentUserId);
          console.error("[useTimeBot] hydrateFromServer:", error);
        }
      }
    }

    hydrateFromServer(userId);

    return () => {
      cancelled = true;
    };
  }, [hydrated, userId, enabled]);

  // Write-through to localStorage on idle so token-by-token streaming never thrashes storage.
  useEffect(() => {
    if (!hydrated) return;

    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);

    persistTimerRef.current = setTimeout(() => {
      try {
        const payload: PersistedState = {
          activeThreadId,
          threads: threads.map((thread) => ({
            id: thread.id,
            title: thread.title,
            createdAt: thread.createdAt,
            updatedAt: thread.updatedAt,
            messages: thread.messages
              .slice(-MAX_PERSISTED_MESSAGES)
              .map(normalizeMessage),
          })),
        };

        localStorage.setItem(storageKey(userId), JSON.stringify(payload));
        localStorage.removeItem(legacyStorageKey(userId));
      } catch (error: unknown) {
        console.error("[useTimeBot] persist history:", error);
      }
    }, PERSIST_DEBOUNCE_MS);

    return () => {
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
    };
  }, [threads, activeThreadId, userId, hydrated]);

  // Synchronize settled conversation state and executed keys to PostgreSQL.
  useEffect(() => {
    if (!hydrated || !userId || isStreaming || serverHydratedUser !== userId) {
      return;
    }

    const hasMeaningfulContent =
      serverHadThreadsRef.current ||
      threads.some(
        (thread) =>
          thread.messages.length > 0 || thread.title !== NEW_THREAD_TITLE,
      );
    if (!hasMeaningfulContent) return;

    const signature = buildSyncSignature(activeThreadId, threads, executedKeys);
    if (signature === lastSyncedSignatureRef.current) return;

    if (serverSyncTimerRef.current) clearTimeout(serverSyncTimerRef.current);

    serverSyncTimerRef.current = setTimeout(() => {
      const payloadThreads = threads.map((thread) => ({
        id: thread.id,
        title: thread.title || NEW_THREAD_TITLE,
        createdAt: thread.createdAt,
        updatedAt: thread.updatedAt,
        messages: thread.messages
          .slice(-MAX_PERSISTED_MESSAGES)
          .map(normalizeMessage),
      }));

      lastSyncedSignatureRef.current = signature;
      serverHadThreadsRef.current = payloadThreads.length > 0;

      fetch("/api/ai/threads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activeThreadId,
          threads: payloadThreads,
          executedKeys,
        }),
      }).catch((error: unknown) => {
        console.error("[useTimeBot] sync threads to DB:", error);
      });
    }, SERVER_SYNC_DEBOUNCE_MS);

    return () => {
      if (serverSyncTimerRef.current) clearTimeout(serverSyncTimerRef.current);
    };
  }, [
    threads,
    activeThreadId,
    userId,
    hydrated,
    isStreaming,
    executedKeys,
    serverHydratedUser,
  ]);

  const messages = useMemo(
    () =>
      threads.find((thread) => thread.id === activeThreadId)?.messages ?? [],
    [threads, activeThreadId],
  );

  const threadSummaries = useMemo<TimeBotThreadSummary[]>(
    () =>
      [...threads]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((thread) => {
          const lastMessage = thread.messages[thread.messages.length - 1];

          return {
            id: thread.id,
            title: thread.title,
            createdAt: thread.createdAt,
            updatedAt: thread.updatedAt,
            messageCount: thread.messages.length,
            preview: (lastMessage?.content ?? "")
              .replace(/[#*`>_-]/g, "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 90),
          };
        }),
    [threads],
  );

  const updateThread = useCallback(
    (threadId: string, updater: (thread: TimeBotThread) => TimeBotThread) => {
      setThreads((previous) => {
        const next = previous.map((thread) =>
          thread.id === threadId ? updater(thread) : thread,
        );
        threadsRef.current = next;
        return next;
      });
    },
    [],
  );

  /**
   * The conversation a write belongs to, falling back to the most recent one
   * when the active id has not landed yet. Returns an empty string only when
   * there is no conversation at all — the caller creates one.
   */
  const resolveTargetThreadId = useCallback((): string => {
    const current = activeThreadIdRef.current;
    if (current && threadsRef.current.some((thread) => thread.id === current)) {
      return current;
    }

    return threadsRef.current[0]?.id ?? "";
  }, []);

  const updateActiveThread = useCallback(
    (updater: (thread: TimeBotThread) => TimeBotThread) => {
      const threadId = resolveTargetThreadId();
      if (!threadId) return;

      updateThread(threadId, updater);
    },
    [resolveTargetThreadId, updateThread],
  );

  const loadBriefing = useCallback(async () => {
    setIsLoadingBriefing(true);

    try {
      const params = new URLSearchParams({ timeZone: resolveTimeZone() });
      if (activePath) params.set("activePath", activePath);

      const res = await fetch(`/api/ai/context?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = (await res.json()) as TimeBotBriefing;
      setBriefing(data);
      setSuggestions((current) =>
        current.length > 0 ? current : data.suggestions,
      );
    } catch (error: unknown) {
      console.error("[useTimeBot] loadBriefing:", error);
    } finally {
      setIsLoadingBriefing(false);
    }
  }, [activePath]);

  useEffect(() => {
    if (!enabled) return;
    loadBriefing();
  }, [enabled, loadBriefing]);

  const stop = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    isStreamingRef.current = false;
    setIsStreaming(false);
  }, []);

  const streamAssistantReply = useCallback(
    async ({
      threadId,
      assistantMessageId,
      messageText,
      attachments = [],
      history,
      shouldDrainQueue = true,
    }: {
      threadId: string;
      assistantMessageId: string;
      messageText: string;
      attachments?: ChatAttachmentPayload[];
      history: Array<{ role: "user" | "assistant"; content: string }>;
      shouldDrainQueue?: boolean;
    }): Promise<void> => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }

      isStreamingRef.current = true;
      setIsStreaming(true);
      setSuggestions([]);

      const controller = new AbortController();
      abortRef.current = controller;

      const patch = (updater: (message: TimeBotMessage) => TimeBotMessage) => {
        updateThread(threadId, (thread) => {
          const nextMessages = thread.messages.map((message) =>
            message.id === assistantMessageId ? updater(message) : message,
          );
          return {
            ...thread,
            updatedAt: Date.now(),
            messages: nextMessages,
            forks: thread.forks
              ? syncActiveTailIntoForks(nextMessages, thread.forks)
              : undefined,
          };
        });
      };

      let finishedCleanly = false;

      try {
        const selectedDate = activePath?.startsWith("/dashboard/time")
          ? (useUIStore.getState().timePageDate ?? undefined)
          : undefined;
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-timezone": resolveTimeZone(),
          },
          body: JSON.stringify({
            message: messageText,
            ...(attachments.length > 0 ? { attachments } : {}),
            history,
            context: {
              activePath,
              timeZone: resolveTimeZone(),
              ...(selectedDate ? { selectedDate } : {}),
            },
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const payload = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          throw new Error(payload?.error ?? "Falha na resposta do TimeBot");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let isDone = false;

        while (!isDone) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          let boundary = buffer.indexOf("\n\n");

          while (boundary !== -1) {
            const rawEvent = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            const data = rawEvent
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim())
              .join("\n");

            if (data) {
              let event: AgentEvent | null = null;
              try {
                event = JSON.parse(data) as AgentEvent;
              } catch (error: unknown) {
                console.error("[useTimeBot] parse event:", error);
              }

              if (event) {
                applyEvent(event, patch, setSuggestions);
                if (event.type === "done") {
                  isDone = true;
                  finishedCleanly = true;
                  try {
                    await reader.cancel();
                  } catch {
                    // Ignore cancel error
                  }
                  break;
                }
              }
            }

            boundary = buffer.indexOf("\n\n");
          }
        }
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") {
          patch((message) => ({
            ...message,
            content: message.content || "_Resposta interrompida._",
            tools: message.tools.map((tool) =>
              tool.status === "running"
                ? {
                    ...tool,
                    status: "done",
                    durationMs: tool.startedAt
                      ? Math.max(0, Date.now() - tool.startedAt)
                      : tool.durationMs,
                  }
                : tool,
            ),
          }));
        } else {
          console.error("[useTimeBot] send:", error);
          patch((message) => ({
            ...message,
            error:
              error instanceof Error
                ? error.message
                : "Erro ao falar com o TimeBot.",
          }));
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          isStreamingRef.current = false;
          setIsStreaming(false);
          loadBriefing();
          if (finishedCleanly && shouldDrainQueue) {
            setTimeout(() => drainQueueRef.current(), 0);
          }
        }
      }
    },
    [activePath, loadBriefing, updateThread],
  );

  const send = useCallback(
    async (
      text: string,
      inputMode: OperatorInputMode = "text",
      attachments: ChatAttachmentPayload[] = [],
      options?: { preempt?: boolean },
    ): Promise<void> => {
      const trimmed = text.trim();
      if (!trimmed && attachments.length === 0) return;

      // Queue follow-ups when streaming unless explicitly preempted (e.g. voice hand-off or "Send now").
      if (isStreamingRef.current && !options?.preempt) {
        const queued: QueuedChatMessage = {
          id: createId(),
          text: trimmed,
          inputMode,
          attachments,
        };
        setQueuedMessages((prev) => {
          const next = [...prev, queued];
          queuedMessagesRef.current = next;
          return next;
        });
        return;
      }

      lastUserMessageRef.current = trimmed;

      const userMessage = createMessage(
        "user",
        trimmed,
        inputMode,
        attachments,
      );
      const assistantMessage = createMessage("assistant", "", inputMode);

      // Pinned once, so every later patch lands in the same conversation even
      // if the user switches threads mid-stream.
      let threadId = resolveTargetThreadId();

      // Restoring history has not produced a conversation yet — a send fired
      // from a mount-time effect gets one rather than being written nowhere.
      if (!threadId) {
        const thread = createThread();
        threadId = thread.id;

        threadsRef.current = [thread, ...threadsRef.current];
        activeThreadIdRef.current = threadId;
        setThreads((previous) => [thread, ...previous]);
        setActiveThreadId(threadId);
      }

      // Snapshot before appending so the server never sees the empty reply.
      const activeThread = threadsRef.current.find(
        (thread) => thread.id === threadId,
      );

      const history = (activeThread?.messages ?? [])
        .slice(-HISTORY_WINDOW)
        .map((message) => ({ role: message.role, content: message.content }))
        .filter((item) => item.content.length > 0);

      const titleSeed = trimmed || attachments[0]?.name || NEW_THREAD_TITLE;

      updateThread(threadId, (thread) => {
        const nextMessages = [
          ...thread.messages,
          userMessage,
          assistantMessage,
        ];
        return {
          ...thread,
          title:
            thread.title === NEW_THREAD_TITLE
              ? deriveTitle(titleSeed)
              : thread.title,
          updatedAt: Date.now(),
          messages: nextMessages,
          forks: thread.forks
            ? syncActiveTailIntoForks(nextMessages, thread.forks)
            : undefined,
        };
      });

      await streamAssistantReply({
        threadId,
        assistantMessageId: assistantMessage.id,
        messageText: trimmed,
        attachments,
        history,
      });
    },
    [resolveTargetThreadId, streamAssistantReply, updateThread],
  );

  // Drain the next queued follow-up automatically once a stream settles cleanly.
  useEffect(() => {
    drainQueueRef.current = () => {
      if (isStreamingRef.current) return;
      const [nextItem, ...rest] = queuedMessagesRef.current;
      if (!nextItem) return;
      queuedMessagesRef.current = rest;
      setQueuedMessages(rest);
      void send(nextItem.text, nextItem.inputMode, nextItem.attachments, {
        preempt: true,
      });
    };
  }, [send]);

  const editQueuedMessage = useCallback((id: string, nextText: string) => {
    setQueuedMessages((prev) => {
      const next = prev.map((item) =>
        item.id === id ? { ...item, text: nextText } : item,
      );
      queuedMessagesRef.current = next;
      return next;
    });
  }, []);

  const removeQueuedMessage = useCallback((id: string) => {
    setQueuedMessages((prev) => {
      const next = prev.filter((item) => item.id !== id);
      queuedMessagesRef.current = next;
      return next;
    });
  }, []);

  const moveQueuedMessage = useCallback(
    (id: string, direction: "up" | "down") => {
      setQueuedMessages((prev) => {
        const index = prev.findIndex((item) => item.id === id);
        if (index < 0) return prev;
        const target = direction === "up" ? index - 1 : index + 1;
        if (target < 0 || target >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(index, 1);
        if (!moved) return prev;
        copy.splice(target, 0, moved);
        queuedMessagesRef.current = copy;
        return copy;
      });
    },
    [],
  );

  const sendQueuedNow = useCallback(
    (id: string) => {
      const target = queuedMessagesRef.current.find((item) => item.id === id);
      if (!target) return;
      const rest = queuedMessagesRef.current.filter((item) => item.id !== id);
      queuedMessagesRef.current = rest;
      setQueuedMessages(rest);
      void send(target.text, target.inputMode, target.attachments, {
        preempt: true,
      });
    },
    [send],
  );

  /**
   * Edits any prior user message in place, creating a new branch while keeping
   * the previous conversation tail reachable via `< 1 / 2 >` BranchPicker.
   */
  const editAndResend = useCallback(
    async (messageIndex: number, nextContent: string): Promise<void> => {
      const trimmed = nextContent.trim();
      if (!trimmed || isStreamingRef.current) return;

      const threadId = resolveTargetThreadId();
      const thread = threadsRef.current.find((item) => item.id === threadId);
      if (!thread) return;

      const original = thread.messages[messageIndex];
      if (!original || original.role !== "user") return;

      const history = thread.messages
        .slice(0, messageIndex)
        .slice(-HISTORY_WINDOW)
        .map((message) => ({ role: message.role, content: message.content }))
        .filter((item) => item.content.length > 0);

      const editedUser = createMessage("user", trimmed, "text");
      const assistantMessage = createMessage("assistant", "", "text");

      updateThread(threadId, (current) => {
        const forked = forkConversationAt(
          current.messages,
          current.forks ?? {},
          messageIndex,
          [editedUser, assistantMessage],
        );
        return {
          ...current,
          updatedAt: Date.now(),
          messages: forked.messages,
          forks: forked.forks,
        };
      });

      lastUserMessageRef.current = trimmed;
      await streamAssistantReply({
        threadId,
        assistantMessageId: assistantMessage.id,
        messageText: trimmed,
        history,
      });
    },
    [resolveTargetThreadId, streamAssistantReply, updateThread],
  );

  /**
   * Regenerates an assistant response as a sibling version (`< 2 / 2 >`)
   * instead of destroying the prior answer.
   */
  const regenerateAt = useCallback(
    async (assistantIndex: number): Promise<void> => {
      if (isStreamingRef.current) return;

      const threadId = resolveTargetThreadId();
      const thread = threadsRef.current.find((item) => item.id === threadId);
      if (!thread) return;

      const targetAssistant = thread.messages[assistantIndex];
      if (!targetAssistant || targetAssistant.role !== "assistant") return;

      // Locate the preceding user message that prompted this reply.
      let userIndex = assistantIndex - 1;
      while (userIndex >= 0 && thread.messages[userIndex]?.role !== "user") {
        userIndex -= 1;
      }
      const promptMessage = userIndex >= 0 ? thread.messages[userIndex] : null;
      if (!promptMessage) return;

      const history = thread.messages
        .slice(0, userIndex)
        .slice(-HISTORY_WINDOW)
        .map((message) => ({ role: message.role, content: message.content }))
        .filter((item) => item.content.length > 0);

      const freshAssistant = createMessage(
        "assistant",
        "",
        promptMessage.inputMode ?? "text",
      );

      updateThread(threadId, (current) => {
        const forked = forkConversationAt(
          current.messages,
          current.forks ?? {},
          assistantIndex,
          [freshAssistant],
        );
        return {
          ...current,
          updatedAt: Date.now(),
          messages: forked.messages,
          forks: forked.forks,
        };
      });

      await streamAssistantReply({
        threadId,
        assistantMessageId: freshAssistant.id,
        messageText: promptMessage.content,
        history,
      });
    },
    [resolveTargetThreadId, streamAssistantReply, updateThread],
  );

  const retryLast = useCallback(() => {
    const threadId = resolveTargetThreadId();
    const thread = threadsRef.current.find((item) => item.id === threadId);
    if (!thread || thread.messages.length === 0) return;

    const lastIdx = thread.messages.length - 1;
    if (thread.messages[lastIdx]?.role === "assistant") {
      void regenerateAt(lastIdx);
    }
  }, [regenerateAt, resolveTargetThreadId]);

  const switchBranch = useCallback(
    (atIndex: number, targetVariantIndex: number) => {
      if (isStreamingRef.current) return;
      updateActiveThread((thread) => {
        const switched = switchConversationBranch(
          thread.messages,
          thread.forks ?? {},
          atIndex,
          targetVariantIndex,
        );
        return {
          ...thread,
          updatedAt: Date.now(),
          messages: switched.messages,
          forks: switched.forks,
        };
      });
    },
    [updateActiveThread],
  );

  const restoreCheckpoint = useCallback(
    (inclusiveEndIndex: number): (() => void) | null => {
      if (isStreamingRef.current) return null;
      const threadId = resolveTargetThreadId();
      const thread = threadsRef.current.find((item) => item.id === threadId);
      if (!thread) return null;

      const snapshotMessages = thread.messages;
      const snapshotForks = thread.forks;

      updateThread(threadId, (current) => {
        const restored = restoreToCheckpoint(
          current.messages,
          current.forks ?? {},
          inclusiveEndIndex,
        );
        return {
          ...current,
          updatedAt: Date.now(),
          messages: restored.messages,
          forks: restored.forks,
        };
      });

      return () => {
        updateThread(threadId, (current) => ({
          ...current,
          updatedAt: Date.now(),
          messages: snapshotMessages,
          forks: snapshotForks,
        }));
      };
    },
    [resolveTargetThreadId, updateThread],
  );

  const setMessageFeedback = useCallback(
    (messageId: string, feedback: "up" | "down" | null) => {
      updateActiveThread((thread) => {
        const nextMessages = thread.messages.map((message) =>
          message.id === messageId
            ? { ...message, feedback: feedback ?? undefined }
            : message,
        );
        return {
          ...thread,
          updatedAt: Date.now(),
          messages: nextMessages,
          forks: thread.forks
            ? syncActiveTailIntoForks(nextMessages, thread.forks)
            : undefined,
        };
      });
    },
    [updateActiveThread],
  );

  /** Empty the current conversation without losing its place in the history. */
  const clear = useCallback(() => {
    stop();
    queuedMessagesRef.current = [];
    setQueuedMessages([]);
    updateActiveThread((thread) => ({
      ...thread,
      title: NEW_THREAD_TITLE,
      updatedAt: Date.now(),
      messages: [],
      forks: undefined,
    }));
    setSuggestions(briefing?.suggestions ?? []);
  }, [briefing?.suggestions, stop, updateActiveThread]);

  /** Start a fresh conversation — reuses the current one when it is untouched. */
  const newThread = useCallback(() => {
    stop();
    setSuggestions(briefing?.suggestions ?? []);

    const current = threadsRef.current.find(
      (thread) => thread.id === activeThreadIdRef.current,
    );

    if (current && current.messages.length === 0) return;

    const thread = createThread();

    threadsRef.current = [thread, ...threadsRef.current];
    activeThreadIdRef.current = thread.id;

    setThreads((previous) => {
      const next = [thread, ...previous];
      if (next.length <= MAX_THREADS) return next;

      // Drop the least recently used conversations, never the active one.
      const sorted = [...next].sort((a, b) => b.updatedAt - a.updatedAt);
      const keep = new Set(sorted.slice(0, MAX_THREADS).map((item) => item.id));
      keep.add(thread.id);

      return next.filter((item) => keep.has(item.id));
    });

    setActiveThreadId(thread.id);
  }, [briefing?.suggestions, stop]);

  const selectThread = useCallback(
    (threadId: string) => {
      if (threadId === activeThreadIdRef.current) return;

      stop();
      activeThreadIdRef.current = threadId;
      setActiveThreadId(threadId);
      setSuggestions(briefing?.suggestions ?? []);
      // Retry must never replay a message from the conversation we just left.
      lastUserMessageRef.current = "";
    },
    [briefing?.suggestions, stop],
  );

  const deleteThread = useCallback(
    (threadId: string) => {
      const remaining = threadsRef.current.filter(
        (thread) => thread.id !== threadId,
      );
      const next = remaining.length > 0 ? remaining : [createThread()];

      threadsRef.current = next;
      setThreads(next);

      if (threadId === activeThreadIdRef.current) {
        const fallback = [...next].sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (fallback) {
          activeThreadIdRef.current = fallback.id;
          setActiveThreadId(fallback.id);
          lastUserMessageRef.current = "";
        }
      }

      if (userId) {
        fetch(`/api/ai/threads/${encodeURIComponent(threadId)}`, {
          method: "DELETE",
        }).catch((error: unknown) => {
          console.error("[useTimeBot] deleteThread:", error);
        });
      }
    },
    [userId],
  );

  const renameThread = useCallback(
    (threadId: string, title: string) => {
      const clean = title.replace(/\s+/g, " ").trim().slice(0, 60);
      if (!clean) return;

      const now = Date.now();
      setThreads((previous) =>
        previous.map((thread) =>
          thread.id === threadId
            ? { ...thread, title: clean, updatedAt: now }
            : thread,
        ),
      );

      if (userId) {
        fetch(`/api/ai/threads/${encodeURIComponent(threadId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: clean }),
        }).catch((error: unknown) => {
          console.error("[useTimeBot] renameThread:", error);
        });
      }
    },
    [userId],
  );

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === activeThreadId) ?? null,
    [threads, activeThreadId],
  );

  return {
    messages,
    activeForks: activeThread?.forks,
    isStreaming,
    queuedMessages,
    suggestions,
    briefing,
    isLoadingBriefing,
    threads: threadSummaries,
    activeThreadId,
    activeThreadTitle: activeThread?.title ?? NEW_THREAD_TITLE,
    send,
    stop,
    retryLast,
    regenerateAt,
    editAndResend,
    switchBranch,
    restoreCheckpoint,
    setMessageFeedback,
    editQueuedMessage,
    removeQueuedMessage,
    moveQueuedMessage,
    sendQueuedNow,
    clear,
    newThread,
    selectThread,
    deleteThread,
    renameThread,
    refreshBriefing: loadBriefing,
  };
}

function applyEvent(
  event: AgentEvent,
  patch: (updater: (message: TimeBotMessage) => TimeBotMessage) => void,
  setSuggestions: (items: string[]) => void,
): void {
  switch (event.type) {
    case "meta":
      patch((message) => ({ ...message, provider: event.provider }));
      break;

    case "text":
      patch((message) => ({
        ...message,
        content: message.content + event.delta,
      }));
      break;

    case "tool_start":
      patch((message) => ({
        ...message,
        tools: [
          ...message.tools,
          {
            id: event.id,
            name: event.name,
            label: event.label,
            status: "running",
            startedAt: Date.now(),
          },
        ],
      }));
      break;

    case "tool_end":
      patch((message) => ({
        ...message,
        tools: message.tools.map((tool) =>
          tool.id === event.id
            ? {
                ...tool,
                label: event.label,
                status: event.ok ? "done" : "failed",
                durationMs: tool.startedAt
                  ? Math.max(0, Date.now() - tool.startedAt)
                  : undefined,
              }
            : tool,
        ),
      }));
      break;

    case "card":
      patch((message) => ({
        ...message,
        cards: [...message.cards, event.card],
      }));
      break;

    case "action":
      patch((message) => ({
        ...message,
        actions: [...message.actions, event.action],
      }));
      break;

    case "suggestions":
      setSuggestions(event.items);
      break;

    case "error":
      patch((message) => ({ ...message, error: event.message }));
      break;

    default:
      break;
  }
}
