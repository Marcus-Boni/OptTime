"use client";

import { format, isSameDay, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AnimatePresence, motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  ArrowUpRight,
  AudioLines,
  BookmarkCheck,
  Bot,
  Check,
  ChevronDown,
  Copy,
  Download,
  History,
  Keyboard,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  MoreVertical,
  PanelLeft,
  Pencil,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AiAgentTrace, AiTextLoading } from "@/components/ai/AiAgentTrace";
import { AiMessageQueue } from "@/components/ai/AiMessageQueue";
import { AssistantActionView } from "@/components/ai/AssistantActions";
import { AssistantCardView } from "@/components/ai/AssistantCards";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  Attachments,
} from "@/components/ai/Attachments";
import {
  BranchPicker,
  InlineMessageEditor,
} from "@/components/ai/BranchPicker";
import { BriefingPanel } from "@/components/ai/BriefingPanel";
import {
  ChatComposer,
  type ChatComposerHandle,
} from "@/components/ai/ChatComposer";
import { ConversationList } from "@/components/ai/ConversationList";
import { FileUpload, FileUploadContent } from "@/components/ai/FileUpload";
import { MarkdownContent } from "@/components/ai/MarkdownContent";
import { OperatorHistoryPanel } from "@/components/ai/operator/OperatorHistoryPanel";
import { OperatorModeChip } from "@/components/ai/operator/OperatorModeChip";
import { ShortcutsHelp } from "@/components/ai/ShortcutsHelp";
import { UserAvatar } from "@/components/shared/user-avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ActionTooltip } from "@/components/ui/tooltip";
import type { AssistantPanelMode } from "@/hooks/use-assistant-panel";
import { useModifierKey } from "@/hooks/use-modifier-key";
import { useOperatorPolicy } from "@/hooks/use-operator-policy";
import { useSpeechSynthesis } from "@/hooks/use-speech-synthesis";
import { type TimeBotMessage, useTimeBot } from "@/hooks/use-timebot";
import type { AppRole } from "@/lib/access-control";
import {
  type ChatAttachmentPayload,
  MAX_ATTACHMENTS_PER_MESSAGE,
  type PendingAttachment,
  prepareAttachmentFile,
} from "@/lib/ai/attachments";
import { type BranchInfo, getBranchInfoAt } from "@/lib/ai/branches";
import { OPERATOR_MODE_META } from "@/lib/ai/operator/policy";
import { OPERATOR_SETTINGS_PATH } from "@/lib/ai/operator/routes";
import type { OperatorInputMode, OperatorMode } from "@/lib/ai/operator/types";
import {
  consumePendingVoiceCommand,
  VOICE_COMMAND_EVENT,
} from "@/lib/ai/operator/voice-events";
import {
  buildTranscriptFileName,
  buildTranscriptMarkdown,
  downloadTranscript,
} from "@/lib/ai/transcript";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export interface TimeBotChatProps {
  activePath?: string;
  isOpen: boolean;
  mode: AssistantPanelMode;
  isCompactViewport: boolean;
  /** Id applied to the panel heading so the dialog can reference it. */
  titleId: string;
  onToggleFullscreen: () => void;
  onClose: () => void;
  /** Opens the hands-free voice overlay. Omitted when voice is disabled. */
  onOpenVoiceMode?: () => void;
}

/** Section heading inside the overflow menu. */
const MENU_SECTION_CLASS =
  "px-2 py-1 font-medium text-[10px] text-muted-foreground uppercase tracking-wide";

function formatDayLabel(timestamp: number): string {
  const date = new Date(timestamp);

  if (isToday(date)) return "Hoje";
  if (isYesterday(date)) return "Ontem";

  return format(date, "d 'de' MMMM", { locale: ptBR });
}

function BriefingSkeleton() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-4"
    >
      <output className="sr-only">Carregando seu resumo</output>

      <div className="space-y-1.5">
        <div className="h-5 w-44 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800/80" />
        <div className="h-3 w-32 animate-pulse rounded-md bg-neutral-200/70 dark:bg-neutral-800/50" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-border/40 bg-neutral-100/60 p-3 dark:border-white/10 dark:bg-neutral-900/60">
          <div className="h-3 w-12 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="mt-2 h-6 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
        </div>
        <div className="rounded-xl border border-border/40 bg-neutral-100/60 p-3 dark:border-white/10 dark:bg-neutral-900/60">
          <div className="h-3 w-16 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="mt-2 h-6 w-20 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="mt-2.5 h-1.5 w-full animate-pulse rounded-full bg-neutral-200 dark:bg-neutral-800" />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2.5 rounded-xl border border-border/40 bg-neutral-100/40 p-3 dark:border-white/10 dark:bg-neutral-900/40">
          <div className="h-7 w-7 shrink-0 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800/50" />
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl border border-border/40 bg-neutral-100/40 p-3 dark:border-white/10 dark:bg-neutral-900/40">
          <div className="h-7 w-7 shrink-0 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-2.5 w-2/5 animate-pulse rounded bg-neutral-200/70 dark:bg-neutral-800/50" />
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="h-3 w-28 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="flex flex-wrap gap-1.5">
          <div className="h-7 w-24 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-7 w-32 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-7 w-28 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
        </div>
      </div>
    </motion.div>
  );
}

function IconAction({
  icon: Icon,
  label,
  shortcut,
  onClick,
  active,
  className,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  onClick: () => void;
  active?: boolean;
  className?: string;
}) {
  return (
    <ActionTooltip label={label} shortcut={shortcut} side="bottom">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={active}
        className={cn(
          "cursor-pointer rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60",
          active && "bg-orange-500/20 text-orange-300",
          className,
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    </ActionTooltip>
  );
}

function MessageActions({
  message,
  branch,
  onPrevBranch,
  onNextBranch,
  onRegenerate,
  canRegenerate,
  canCheckpoint,
  onCheckpoint,
  canSpeak,
  isSpeaking,
  onToggleSpeak,
  onFeedback,
}: {
  message: TimeBotMessage;
  branch: BranchInfo | null;
  onPrevBranch: () => void;
  onNextBranch: () => void;
  onRegenerate: () => void;
  canRegenerate: boolean;
  canCheckpoint: boolean;
  onCheckpoint: () => void;
  canSpeak: boolean;
  isSpeaking: boolean;
  onToggleSpeak: () => void;
  onFeedback: (value: "up" | "down" | null) => void;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (error: unknown) {
      console.error("[TimeBotChat] handleCopy:", error);
      toast.error("Não foi possível copiar a resposta.");
    }
  }

  function handleFeedbackClick(kind: "up" | "down"): void {
    const next = message.feedback === kind ? null : kind;
    onFeedback(next);
    if (next === "up") {
      toast.success("Obrigado pelo retorno positivo.");
    } else if (next === "down") {
      toast.info(
        "Feedback registrado. Você pode regenerar ou editar a pergunta.",
      );
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1 border-border/30 border-t pt-1.5 dark:border-white/[0.06]">
      {branch && (
        <BranchPicker
          branch={branch}
          onPrev={onPrevBranch}
          onNext={onNextBranch}
          className="mr-1"
        />
      )}

      <ActionTooltip
        label={copied ? "Copiado!" : "Copiar mensagem"}
        side="bottom"
      >
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copiar mensagem"
          className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-foreground dark:text-neutral-400 dark:hover:bg-neutral-800"
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </ActionTooltip>

      {canSpeak && (
        <ActionTooltip
          label={isSpeaking ? "Parar leitura em voz alta" : "Ouvir resposta"}
          side="bottom"
        >
          <button
            type="button"
            onClick={onToggleSpeak}
            aria-label={
              isSpeaking ? "Parar leitura em voz alta" : "Ouvir resposta"
            }
            aria-pressed={isSpeaking}
            className={cn(
              "cursor-pointer rounded-md p-1 transition-colors",
              isSpeaking
                ? "bg-orange-500/15 text-orange-500 dark:text-orange-400"
                : "text-neutral-500 hover:bg-neutral-200/70 hover:text-foreground dark:text-neutral-400 dark:hover:bg-neutral-800",
            )}
          >
            {isSpeaking ? (
              <VolumeX className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </ActionTooltip>
      )}

      {canRegenerate && (
        <ActionTooltip
          label="Gerar outra versão (mantém esta salva)"
          side="bottom"
        >
          <button
            type="button"
            onClick={onRegenerate}
            aria-label="Gerar outra versão da resposta"
            className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-foreground dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
          </button>
        </ActionTooltip>
      )}

      {canCheckpoint && (
        <ActionTooltip label="Restaurar conversa até este ponto" side="bottom">
          <button
            type="button"
            onClick={onCheckpoint}
            aria-label="Restaurar conversa até este ponto"
            className="cursor-pointer rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-200/70 hover:text-foreground dark:text-neutral-400 dark:hover:bg-neutral-800"
          >
            <BookmarkCheck className="h-3 w-3" aria-hidden="true" />
          </button>
        </ActionTooltip>
      )}

      {/* prompt-kit FeedbackBar controls */}
      <span
        aria-hidden="true"
        className="mx-0.5 h-3 w-px bg-border/60 dark:bg-white/10"
      />
      <ActionTooltip label="Resposta útil" side="bottom">
        <button
          type="button"
          onClick={() => handleFeedbackClick("up")}
          aria-label="Marcar resposta como útil"
          aria-pressed={message.feedback === "up"}
          className={cn(
            "cursor-pointer rounded-md p-1 transition-colors",
            message.feedback === "up"
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "text-neutral-500 hover:bg-neutral-200/70 hover:text-foreground dark:text-neutral-400 dark:hover:bg-neutral-800",
          )}
        >
          <ThumbsUp className="h-3 w-3" aria-hidden="true" />
        </button>
      </ActionTooltip>
      <ActionTooltip label="Resposta pode melhorar" side="bottom">
        <button
          type="button"
          onClick={() => handleFeedbackClick("down")}
          aria-label="Marcar resposta como pouco útil"
          aria-pressed={message.feedback === "down"}
          className={cn(
            "cursor-pointer rounded-md p-1 transition-colors",
            message.feedback === "down"
              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              : "text-neutral-500 hover:bg-neutral-200/70 hover:text-foreground dark:text-neutral-400 dark:hover:bg-neutral-800",
          )}
        >
          <ThumbsDown className="h-3 w-3" aria-hidden="true" />
        </button>
      </ActionTooltip>

      {message.provider && (
        <ActionTooltip
          label={`Provedor de IA: ${message.provider.toUpperCase()}`}
          side="bottom"
        >
          <span className="ml-auto cursor-default rounded-md bg-neutral-200/60 px-1.5 py-0.5 font-mono text-[9px] text-neutral-600 uppercase dark:bg-white/[0.04] dark:text-neutral-400">
            {message.provider}
          </span>
        </ActionTooltip>
      )}
    </div>
  );
}

function MessageBubble({
  message,
  userName,
  userImage,
  isLast,
  isStreaming,
  isFullscreen,
  isEditingInline,
  branch,
  onPrevBranch,
  onNextBranch,
  canSpeak,
  isSpeakingThis,
  onToggleSpeak,
  onRegenerate,
  onCheckpoint,
  onStartEdit,
  onCancelEdit,
  onCommitEdit,
  onFeedback,
  onPrompt,
}: {
  message: TimeBotMessage;
  userName: string;
  userImage?: string | null;
  isLast: boolean;
  isStreaming: boolean;
  isFullscreen: boolean;
  isEditingInline: boolean;
  branch: BranchInfo | null;
  onPrevBranch: () => void;
  onNextBranch: () => void;
  canSpeak: boolean;
  isSpeakingThis: boolean;
  onToggleSpeak: () => void;
  onRegenerate: () => void;
  onCheckpoint: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onCommitEdit: (nextContent: string) => void;
  onFeedback: (value: "up" | "down" | null) => void;
  onPrompt: (prompt: string) => void;
}) {
  const isUser = message.role === "user";
  const isThinking = !isUser && isLast && isStreaming && message.content === "";
  const hasAttachments = Boolean(
    message.attachments && message.attachments.length > 0,
  );
  const hasProseSurface =
    (isUser && message.content.trim().length > 0) ||
    (!isUser &&
      (isThinking ||
        message.content.trim().length > 0 ||
        Boolean(message.error)));

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className={cn(
        "group flex gap-3",
        isUser ? "flex-row-reverse" : "flex-row",
      )}
    >
      {isUser ? (
        <UserAvatar
          name={userName}
          image={userImage}
          size="sm"
          className="h-7 w-7 shrink-0 border-none text-[10px]"
        />
      ) : (
        <div
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-sm transition-all",
            isLast &&
              isStreaming &&
              "shadow-md shadow-orange-500/30 ring-2 ring-orange-500/40",
          )}
        >
          <Bot className="h-4 w-4" aria-hidden="true" />
        </div>
      )}

      <div
        className={cn(
          "min-w-0 space-y-2.5",
          isUser
            ? isEditingInline
              ? "w-full max-w-[88%]"
              : isFullscreen
                ? "max-w-[72%]"
                : "max-w-[85%]"
            : "w-full max-w-[90%]",
        )}
      >
        {/* User message attachments rendered with elements.ai-sdk.dev Attachments */}
        {isUser && hasAttachments && message.attachments && (
          <Attachments
            variant={message.attachments.length === 1 ? "list" : "grid"}
          >
            {message.attachments.map((att) => (
              <Attachment
                key={att.id}
                data={{
                  ...att,
                  previewUrl: message.previewUrls?.[att.id],
                }}
              >
                <AttachmentPreview />
                <AttachmentInfo />
              </Attachment>
            ))}
          </Attachments>
        )}

        {/* KokonutUI + assistant-ui Collapsible Agent Step Trace */}
        {!isUser && message.tools.length > 0 && (
          <AiAgentTrace tools={message.tools} />
        )}

        {/* Primary prose bubble or inline branch editor */}
        {isUser && isEditingInline ? (
          <InlineMessageEditor
            initialValue={message.content}
            onCancel={onCancelEdit}
            onSave={onCommitEdit}
          />
        ) : (
          hasProseSurface && (
            <div
              className={cn(
                "rounded-2xl px-4 py-3 transition-all",
                isFullscreen ? "text-[13.5px]" : "text-xs",
                isUser
                  ? "bg-orange-500 text-white shadow-sm dark:bg-orange-600"
                  : "bg-neutral-100/85 text-neutral-800 ring-1 ring-black/[0.06] dark:bg-neutral-900/90 dark:text-neutral-200 dark:ring-white/[0.08]",
              )}
            >
              {isUser ? (
                <p className="whitespace-pre-wrap break-words leading-relaxed">
                  {message.content}
                </p>
              ) : isThinking ? (
                <AiTextLoading />
              ) : (
                <>
                  <MarkdownContent content={message.content} />
                  {isStreaming && isLast && (
                    <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-orange-500 align-middle shadow-xs shadow-orange-500/50 motion-reduce:animate-none" />
                  )}
                </>
              )}

              {message.error && (
                <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-red-500/10 px-2.5 py-2 text-[11px] text-red-600 ring-1 ring-red-500/20 dark:text-red-400">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{message.error}</span>
                </p>
              )}

              {!isUser && !isStreaming && message.content.length > 0 && (
                <MessageActions
                  message={message}
                  branch={branch}
                  onPrevBranch={onPrevBranch}
                  onNextBranch={onNextBranch}
                  onRegenerate={onRegenerate}
                  canRegenerate={!isStreaming}
                  canCheckpoint={!isLast && !isStreaming}
                  onCheckpoint={onCheckpoint}
                  canSpeak={canSpeak}
                  isSpeaking={isSpeakingThis}
                  onToggleSpeak={onToggleSpeak}
                  onFeedback={onFeedback}
                />
              )}
            </div>
          )
        )}

        {/* De-nested Data Cards, Generative UI specs & OptionList cards */}
        {message.cards.length > 0 && (
          <div
            className={cn(
              "grid gap-3",
              isFullscreen &&
                message.cards.length > 1 &&
                !message.cards.some((c) => c.kind === "generative_ui")
                ? "grid-cols-1 lg:grid-cols-2"
                : "grid-cols-1",
            )}
          >
            {message.cards.map((card, index) => (
              <AssistantCardView
                key={`${card.kind}-${index}`}
                card={card}
                onPrompt={onPrompt}
                isStreaming={isStreaming}
              />
            ))}
          </div>
        )}

        {/* De-nested Interactive Action Cards */}
        {message.actions.length > 0 && (
          <div className="space-y-2.5">
            {message.actions.map((action, index) => (
              <AssistantActionView
                key={`${action.kind}-${index}`}
                action={action}
                inputMode={message.inputMode}
              />
            ))}
          </div>
        )}

        <div
          className={cn(
            "flex items-center gap-2 px-1 text-[10px] text-neutral-500 transition-opacity dark:text-neutral-400",
            isUser ? "justify-end" : "justify-start",
            isFullscreen || Boolean(branch)
              ? "opacity-100"
              : "opacity-0 focus-within:opacity-100 group-hover:opacity-100",
          )}
        >
          {isUser && branch && (
            <BranchPicker
              branch={branch}
              onPrev={onPrevBranch}
              onNext={onNextBranch}
              disabled={isStreaming}
            />
          )}

          <time dateTime={new Date(message.createdAt).toISOString()}>
            {format(new Date(message.createdAt), "HH:mm")}
          </time>

          {isUser && !isStreaming && !isEditingInline && (
            <button
              type="button"
              onClick={onStartEdit}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors hover:text-orange-600 dark:hover:text-orange-400"
            >
              <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Editar</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function TimeBotChat({
  activePath,
  isOpen,
  mode,
  isCompactViewport,
  titleId,
  onToggleFullscreen,
  onClose,
  onOpenVoiceMode,
}: TimeBotChatProps) {
  const { data: session } = useSession();
  const user = session?.user;

  const {
    messages,
    activeForks,
    isStreaming,
    queuedMessages,
    suggestions,
    briefing,
    isLoadingBriefing,
    threads,
    activeThreadId,
    activeThreadTitle,
    send,
    stop,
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
  } = useTimeBot({ userId: user?.id, activePath, enabled: isOpen });

  // The server is the source of truth for the role — the session type omits it.
  const role: AppRole = briefing?.role ?? "member";

  const isFullscreen = mode === "fullscreen" && !isCompactViewport;

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ChatComposerHandle>(null);

  const [isPinnedToBottom, setIsPinnedToBottom] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showActionLog, setShowActionLog] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<
    PendingAttachment[]
  >([]);
  const [activeSpeechMessageId, setActiveSpeechMessageId] = useState<
    string | null
  >(null);

  const hasMessages = messages.length > 0;

  // Approximate character count of the active sliding window (last 12 messages)
  const conversationChars = useMemo(() => {
    return messages.slice(-12).reduce((sum, msg) => {
      const cardsChars = msg.cards.length * 420;
      const actionsChars = msg.actions.length * 260;
      return sum + msg.content.length + cardsChars + actionsChars;
    }, 0);
  }, [messages]);

  // Only auto-scroll while the user is already following the conversation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `messages` is the streaming trigger, not a value read here
  useEffect(() => {
    if (!isPinnedToBottom) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [isPinnedToBottom, messages]);

  // Land the caret in the composer whenever the panel opens or changes shape.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `mode` re-focuses after the layout switch
  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => composerRef.current?.focus(), 220);
    return () => clearTimeout(timer);
  }, [isOpen, mode]);

  // The docked panel is too narrow to keep a modal history sitting on top of it.
  useEffect(() => {
    if (!isFullscreen) setShowHistory(false);
  }, [isFullscreen]);

  /** Latest sender for the voice hand-off, which must not re-subscribe. */
  const sendRef = useRef(send);

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  // A command spoken in the voice overlay is parked while this chat is still
  // mounting, so it is drained here and on every later hand-off.
  //
  // Wait for the session before consuming the command: resolving a user id
  // restores that user's history and would discard a request sent as a guest.
  useEffect(() => {
    if (!isOpen || !user?.id) return;

    function drain() {
      const command = consumePendingVoiceCommand();
      if (!command) return;

      // Voice commands always take priority over an active stream.
      sendRef.current(command.text, "voice", [], { preempt: true });
    }

    // StrictMode replays mount effects. Deferring this irreversible consume
    // lets its first cleanup cancel the drain before a request is started.
    const timer = setTimeout(drain, 0);

    window.addEventListener(VOICE_COMMAND_EVENT, drain);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(VOICE_COMMAND_EVENT, drain);
    };
  }, [isOpen, user?.id]);

  const {
    settings,
    isSaving: isSavingPolicy,
    save: savePolicy,
  } = useOperatorPolicy();
  const speech = useSpeechSynthesis(settings.voiceLocale);
  const modifier = useModifierKey();
  const operatorModeLabel = OPERATOR_MODE_META[settings.mode].label;

  useEffect(() => {
    if (!speech.isSpeaking) {
      setActiveSpeechMessageId(null);
    }
  }, [speech.isSpeaking]);

  /** Guards against re-reading the same reply on unrelated re-renders. */
  const spokenMessageIdRef = useRef<string | null>(null);
  const speakRef = useRef(speech.speak);

  useEffect(() => {
    speakRef.current = speech.speak;
  }, [speech.speak]);

  const lastMessage = messages.at(-1);
  const finishedReplyId =
    !isStreaming && lastMessage?.role === "assistant" && lastMessage.content
      ? lastMessage.id
      : null;

  // Reads a reply aloud once, and only after it has fully streamed in.
  useEffect(() => {
    if (!settings.speakReplies || !finishedReplyId) return;
    if (spokenMessageIdRef.current === finishedReplyId) return;

    spokenMessageIdRef.current = finishedReplyId;

    const content = messages.find(
      (item) => item.id === finishedReplyId,
    )?.content;
    if (content) {
      setActiveSpeechMessageId(finishedReplyId);
      speakRef.current(content);
    }
  }, [settings.speakReplies, finishedReplyId, messages]);

  const handleToggleSpeakMessage = useCallback(
    (message: TimeBotMessage) => {
      if (speech.isSpeaking && activeSpeechMessageId === message.id) {
        speech.cancel();
        setActiveSpeechMessageId(null);
        return;
      }
      setActiveSpeechMessageId(message.id);
      speech.speak(message.content);
    },
    [activeSpeechMessageId, speech],
  );

  const handleScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;

    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    setIsPinnedToBottom(distance < 80);
  }, []);

  const handleClear = useCallback(() => {
    speech.cancel();
    setActiveSpeechMessageId(null);
    clear();
    toast.info("Conversa limpa.");
  }, [clear, speech]);

  const handleModeChange = useCallback(
    async (next: OperatorMode): Promise<void> => {
      const ok = await savePolicy({ mode: next });

      if (ok) {
        toast.success(`Autonomia: ${OPERATOR_MODE_META[next].label}`, {
          description: OPERATOR_MODE_META[next].description,
        });
      } else {
        toast.error("Não foi possível alterar a autonomia do assistente.");
      }
    },
    [savePolicy],
  );

  const handleNewThread = useCallback(() => {
    speech.cancel();
    setActiveSpeechMessageId(null);
    newThread();
    composerRef.current?.focus();
  }, [newThread, speech]);

  const handleExport = useCallback(() => {
    if (messages.length === 0) {
      toast.info("Nada para exportar ainda.");
      return;
    }

    try {
      const markdown = buildTranscriptMarkdown(messages, {
        title: activeThreadTitle,
        userName: user?.name ?? "Você",
      });

      downloadTranscript(markdown, buildTranscriptFileName(activeThreadTitle));
      toast.success("Conversa exportada em Markdown.");
    } catch (error: unknown) {
      console.error("[TimeBotChat] handleExport:", error);
      toast.error("Não foi possível exportar a conversa.");
    }
  }, [activeThreadTitle, messages, user?.name]);

  const handleCopyTranscript = useCallback(async (): Promise<void> => {
    if (messages.length === 0) {
      toast.info("Nada para copiar ainda.");
      return;
    }

    try {
      const markdown = buildTranscriptMarkdown(messages, {
        title: activeThreadTitle,
        userName: user?.name ?? "Você",
      });

      await navigator.clipboard.writeText(markdown);
      toast.success("Transcrição copiada.");
    } catch (error: unknown) {
      console.error("[TimeBotChat] handleCopyTranscript:", error);
      toast.error("Não foi possível copiar a transcrição.");
    }
  }, [activeThreadTitle, messages, user?.name]);

  const handleAddFiles = useCallback((files: File[]) => {
    if (files.length === 0) return;

    setPendingAttachments((current) => {
      const remainingSlots = MAX_ATTACHMENTS_PER_MESSAGE - current.length;
      if (remainingSlots <= 0) {
        toast.info(
          `Limite de ${MAX_ATTACHMENTS_PER_MESSAGE} arquivos por mensagem atingido.`,
        );
        return current;
      }

      const accepted = files.slice(0, remainingSlots);
      if (files.length > remainingSlots) {
        toast.info(
          `Somente os primeiros ${remainingSlots} arquivo(s) foram adicionados.`,
        );
      }

      const placeholders: PendingAttachment[] = accepted.map((file, idx) => ({
        id: `pending-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        kind: "document",
        status: "processing",
      }));

      // Process each file asynchronously and replace its placeholder cleanly.
      accepted.forEach((file, idx) => {
        const placeholderId = placeholders[idx]?.id;
        if (!placeholderId) return;

        void prepareAttachmentFile(file).then((prepared) => {
          setPendingAttachments((latest) =>
            latest.map((item) => (item.id === placeholderId ? prepared : item)),
          );
          if (prepared.status === "error" && prepared.error) {
            toast.error(`${prepared.name}: ${prepared.error}`);
          }
        });
      });

      return [...current, ...placeholders];
    });
  }, []);

  const handleRemoveAttachment = useCallback((id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleComposerSend = useCallback(
    (text: string, inputMode: OperatorInputMode = "text") => {
      const readyAttachments: ChatAttachmentPayload[] = pendingAttachments
        .filter((item) => item.status === "ready")
        .map((item) => ({
          id: item.id,
          name: item.name,
          mimeType: item.mimeType,
          size: item.size,
          kind: item.kind,
          ...(item.summary ? { summary: item.summary } : {}),
          ...(item.imageDataUrl ? { imageDataUrl: item.imageDataUrl } : {}),
          ...(item.extractedText ? { extractedText: item.extractedText } : {}),
        }));

      setPendingAttachments([]);
      void send(text, inputMode, readyAttachments);
    },
    [pendingAttachments, send],
  );

  const handleRestoreCheckpoint = useCallback(
    (inclusiveEndIndex: number) => {
      const undo = restoreCheckpoint(inclusiveEndIndex);
      if (!undo) return;
      toast.success("Conversa restaurada para este ponto.", {
        action: { label: "Desfazer", onClick: undo },
      });
    },
    [restoreCheckpoint],
  );

  // Panel-scoped shortcuts — this tree only exists while the panel is open.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const modifier = event.ctrlKey || event.metaKey;
      if (!modifier) return;

      const key = event.key.toLowerCase();

      if (event.shiftKey && key === "f") {
        event.preventDefault();
        onToggleFullscreen();
        return;
      }

      if (event.shiftKey && key === "o") {
        event.preventDefault();
        handleNewThread();
        return;
      }

      if (event.shiftKey && key === "h") {
        event.preventDefault();
        setShowHistory((previous) => !previous);
        return;
      }

      if (event.shiftKey && key === "e") {
        event.preventDefault();
        handleExport();
        return;
      }

      if (key === "/") {
        event.preventDefault();
        setShowShortcuts(true);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleExport, handleNewThread, onToggleFullscreen]);

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-card text-card-foreground">
      {/* Conversation history — a column in fullscreen, an overlay when docked */}
      <AnimatePresence initial={false}>
        {showHistory && isFullscreen && (
          <motion.aside
            key="history-sidebar"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 264, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="min-h-0 shrink-0 overflow-hidden"
          >
            <div className="h-full w-[264px]">
              <ConversationList
                threads={threads}
                activeThreadId={activeThreadId}
                onSelect={selectThread}
                onCreate={handleNewThread}
                onDelete={deleteThread}
                onRename={renameThread}
                variant="sidebar"
                onClose={() => setShowHistory(false)}
              />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Header */}
        <header
          className={cn(
            "relative shrink-0 border-border/40 border-b bg-gradient-to-r from-neutral-950 via-neutral-900 to-neutral-900 text-white dark:border-white/10",
            isFullscreen ? "px-4 py-3" : "px-3.5 py-3",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/25">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id={titleId}
                    className="font-bold font-sora text-[15px] text-white tracking-tight"
                  >
                    TimeBot
                  </h2>

                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 font-medium text-[10.5px] transition-colors",
                      isStreaming ? "text-orange-300" : "text-neutral-400",
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        isStreaming
                          ? "animate-pulse bg-orange-400 motion-reduce:animate-none"
                          : "bg-emerald-400/90",
                      )}
                      aria-hidden="true"
                    />
                    {isStreaming ? "Respondendo…" : "Pronto"}
                  </span>

                  <OperatorModeChip
                    mode={settings.mode}
                    isSaving={isSavingPolicy}
                    onChange={handleModeChange}
                    compact={!isFullscreen}
                    onNavigateAway={onClose}
                  />
                </div>

                <p className="truncate text-[11px] text-neutral-400">
                  {hasMessages
                    ? activeThreadTitle
                    : "Registre horas e consulte seus dados conversando"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <IconAction
                icon={PanelLeft}
                label={
                  showHistory ? "Ocultar histórico" : "Histórico de conversas"
                }
                shortcut={`${modifier}+Shift+H`}
                onClick={() => setShowHistory((previous) => !previous)}
                active={showHistory}
              />

              <IconAction
                icon={MessageSquarePlus}
                label="Nova conversa"
                shortcut={`${modifier}+Shift+O`}
                onClick={handleNewThread}
              />

              {!isCompactViewport && (
                <IconAction
                  icon={isFullscreen ? Minimize2 : Maximize2}
                  label={
                    isFullscreen
                      ? "Sair da tela cheia"
                      : "Expandir para tela cheia"
                  }
                  shortcut={`${modifier}+Shift+F`}
                  onClick={onToggleFullscreen}
                />
              )}

              <DropdownMenu>
                <ActionTooltip label="Mais opções" side="bottom">
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Mais opções"
                      className="cursor-pointer rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60"
                    >
                      <MoreVertical className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                </ActionTooltip>

                <DropdownMenuContent
                  align="end"
                  className="z-[10001] w-72"
                  sideOffset={8}
                >
                  <DropdownMenuLabel className={MENU_SECTION_CLASS}>
                    Conversa
                  </DropdownMenuLabel>
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={handleNewThread}>
                      <MessageSquarePlus
                        className="h-4 w-4"
                        aria-hidden="true"
                      />
                      Nova conversa
                      <DropdownMenuShortcut>
                        {modifier}+Shift+O
                      </DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setShowHistory((previous) => !previous)}
                    >
                      <PanelLeft className="h-4 w-4" aria-hidden="true" />
                      {showHistory ? "Ocultar histórico" : "Histórico"}
                      <DropdownMenuShortcut>
                        {modifier}+Shift+H
                      </DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleExport}>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Exportar em Markdown
                      <DropdownMenuShortcut>
                        {modifier}+Shift+E
                      </DropdownMenuShortcut>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={handleCopyTranscript}>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copiar transcrição
                    </DropdownMenuItem>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator />

                  <DropdownMenuLabel className={MENU_SECTION_CLASS}>
                    Operador IA
                  </DropdownMenuLabel>
                  <DropdownMenuGroup>
                    {onOpenVoiceMode && (
                      <DropdownMenuItem onClick={onOpenVoiceMode}>
                        <AudioLines className="h-4 w-4" aria-hidden="true" />
                        Comando por voz
                        <DropdownMenuShortcut>
                          {modifier}+Shift+V
                        </DropdownMenuShortcut>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => setShowActionLog(true)}>
                      <History className="h-4 w-4" aria-hidden="true" />
                      Ações executadas
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild className="items-start py-2">
                      <Link href={OPERATOR_SETTINGS_PATH} onClick={onClose}>
                        <SlidersHorizontal
                          className="mt-0.5 h-4 w-4"
                          aria-hidden="true"
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex items-center gap-1">
                            Configurar Operador IA
                            <ArrowUpRight
                              className="size-3.5 opacity-60"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="truncate text-[11px] text-muted-foreground">
                            {operatorModeLabel} · voz, permissões e digest
                          </span>
                        </span>
                      </Link>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem onClick={() => setShowShortcuts(true)}>
                    <Keyboard className="h-4 w-4" aria-hidden="true" />
                    Atalhos do teclado
                    <DropdownMenuShortcut>{modifier}+/</DropdownMenuShortcut>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem
                    variant="destructive"
                    onClick={handleClear}
                    disabled={!hasMessages}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Limpar conversa
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <IconAction
                icon={X}
                label="Fechar assistente"
                shortcut="Esc"
                onClick={onClose}
              />
            </div>
          </div>

          {isStreaming && (
            <motion.span
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              exit={{ scaleX: 0 }}
              transition={{ duration: 0.4 }}
              className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-gradient-to-r from-orange-500 via-amber-400 to-orange-500"
              aria-hidden="true"
            />
          )}
        </header>

        {/* Body — wrapped in prompt-kit FileUpload for full-panel drag-and-drop */}
        <FileUpload onFilesAdded={handleAddFiles}>
          <FileUploadContent />

          {/* Transcript viewport + scroll-to-bottom anchor */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className={cn(
                "min-h-0 flex-1 overflow-y-auto",
                isFullscreen ? "px-6 py-5" : "p-3.5",
              )}
            >
              <div
                className={cn(
                  "space-y-5",
                  isFullscreen && "mx-auto w-full max-w-4xl",
                )}
              >
                {!hasMessages && briefing && (
                  <BriefingPanel briefing={briefing} onPrompt={send} />
                )}

                {!hasMessages && !briefing && isLoadingBriefing && (
                  <BriefingSkeleton />
                )}

                {messages.map((message, index) => {
                  const previous = messages[index - 1];
                  const showDayDivider =
                    !previous ||
                    !isSameDay(
                      new Date(previous.createdAt),
                      new Date(message.createdAt),
                    );
                  const branch = getBranchInfoAt(activeForks, index);

                  return (
                    <div key={message.id} className="space-y-4">
                      {showDayDivider && (
                        <div className="flex items-center gap-2 py-1">
                          <span className="h-px flex-1 bg-border/60 dark:bg-white/10" />
                          <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 font-medium text-[9.5px] text-neutral-600 uppercase tracking-wide dark:bg-neutral-900 dark:text-neutral-400">
                            {formatDayLabel(message.createdAt)}
                          </span>
                          <span className="h-px flex-1 bg-border/60 dark:bg-white/10" />
                        </div>
                      )}

                      <MessageBubble
                        message={message}
                        userName={user?.name ?? "Usuário"}
                        userImage={user?.image}
                        isLast={index === messages.length - 1}
                        isStreaming={isStreaming}
                        isFullscreen={isFullscreen}
                        isEditingInline={editingMessageId === message.id}
                        branch={branch}
                        onPrevBranch={() => {
                          if (branch) switchBranch(index, branch.current - 2);
                        }}
                        onNextBranch={() => {
                          if (branch) switchBranch(index, branch.current);
                        }}
                        canSpeak={speech.isSupported}
                        isSpeakingThis={
                          speech.isSpeaking &&
                          activeSpeechMessageId === message.id
                        }
                        onToggleSpeak={() => handleToggleSpeakMessage(message)}
                        onRegenerate={() => void regenerateAt(index)}
                        onCheckpoint={() => handleRestoreCheckpoint(index)}
                        onStartEdit={() => setEditingMessageId(message.id)}
                        onCancelEdit={() => setEditingMessageId(null)}
                        onCommitEdit={(nextContent) => {
                          setEditingMessageId(null);
                          void editAndResend(index, nextContent);
                        }}
                        onFeedback={(value) =>
                          setMessageFeedback(message.id, value)
                        }
                        onPrompt={(prompt) => void send(prompt)}
                      />
                    </div>
                  );
                })}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Scroll-to-bottom affordance anchored inside the transcript viewport so it never overlaps suggestions or the composer */}
            <AnimatePresence>
              {!isPinnedToBottom && hasMessages && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.9, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.9, y: 6 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => {
                    setIsPinnedToBottom(true);
                    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
                  }}
                  aria-label="Ir para a última mensagem"
                  className="-translate-x-1/2 absolute bottom-3 left-1/2 z-10 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-card/95 px-3 py-1.5 font-medium text-[11px] text-foreground shadow-lg backdrop-blur-sm transition-colors hover:border-orange-500/40 dark:border-white/15 dark:bg-neutral-900/95"
                >
                  {isStreaming && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-orange-500 motion-reduce:animate-none"
                    />
                  )}
                  <span>{isStreaming ? "Respondendo" : "Última mensagem"}</span>
                  <ChevronDown
                    className="h-3.5 w-3.5 text-neutral-500"
                    aria-hidden="true"
                  />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <output className="sr-only" aria-live="polite">
            {isStreaming ? "TimeBot está respondendo." : ""}
          </output>

          {/* Follow-up suggestions */}
          {hasMessages && !isStreaming && suggestions.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                "shrink-0",
                isFullscreen ? "px-6 py-3" : "px-3.5 py-2.5",
              )}
            >
              <div
                className={cn(
                  "flex flex-wrap items-center gap-x-1.5 gap-y-2",
                  isFullscreen && "mx-auto w-full max-w-3xl",
                )}
              >
                <span className="mr-0.5 inline-flex items-center gap-1 font-medium text-[10.5px] text-neutral-500 dark:text-neutral-400">
                  <Sparkles
                    className="h-3 w-3 text-orange-400"
                    aria-hidden="true"
                  />
                  Sugestões:
                </span>
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void send(suggestion)}
                    className="cursor-pointer rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] text-neutral-600 ring-1 ring-black/[0.06] transition-all hover:bg-orange-500/10 hover:text-orange-600 hover:ring-orange-500/30 dark:bg-neutral-900 dark:text-neutral-300 dark:ring-white/10 dark:hover:text-orange-300"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </motion.div>
          )}

          {/* KokonutUI AI Message Queue — follow-ups typed while streaming */}
          <AnimatePresence initial={false}>
            {queuedMessages.length > 0 && (
              <AiMessageQueue
                items={queuedMessages}
                onEdit={editQueuedMessage}
                onRemove={removeQueuedMessage}
                onMove={moveQueuedMessage}
                onSendNow={sendQueuedNow}
                isFullscreen={isFullscreen}
              />
            )}
          </AnimatePresence>

          <ChatComposer
            ref={composerRef}
            role={role}
            isStreaming={isStreaming}
            onSend={handleComposerSend}
            onStop={stop}
            onClear={handleClear}
            onNewThread={handleNewThread}
            attachments={pendingAttachments}
            onAddFiles={handleAddFiles}
            onRemoveAttachment={handleRemoveAttachment}
            variant={isFullscreen ? "fullscreen" : "docked"}
            voiceLocale={settings.voiceLocale}
            onOpenVoiceMode={onOpenVoiceMode}
            messageCount={messages.length}
            conversationChars={conversationChars}
          />

          {/* Docked history overlay */}
          <AnimatePresence>
            {showHistory && !isFullscreen && (
              <>
                <motion.button
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setShowHistory(false)}
                  aria-label="Fechar histórico"
                  tabIndex={-1}
                  className="absolute inset-0 z-20 cursor-default bg-neutral-950/40 backdrop-blur-[2px]"
                />
                <motion.div
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-y-0 left-0 z-30 w-[85%] max-w-[300px]"
                >
                  <ConversationList
                    threads={threads}
                    activeThreadId={activeThreadId}
                    onSelect={(threadId) => {
                      selectThread(threadId);
                      setShowHistory(false);
                    }}
                    onCreate={() => {
                      handleNewThread();
                      setShowHistory(false);
                    }}
                    onDelete={deleteThread}
                    onRename={renameThread}
                    variant="overlay"
                    onClose={() => setShowHistory(false)}
                  />
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </FileUpload>
      </div>

      <ShortcutsHelp
        open={showShortcuts}
        onOpenChange={setShowShortcuts}
        onNavigateAway={onClose}
      />

      <Dialog open={showActionLog} onOpenChange={setShowActionLog}>
        <DialogContent className="z-[10002] max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-orange-500" aria-hidden="true" />
              Ações executadas
            </DialogTitle>
            <DialogDescription className="text-xs">
              O que o assistente fez no seu nome, de onde veio o comando e o que
              ainda pode ser desfeito.
            </DialogDescription>
          </DialogHeader>

          <OperatorHistoryPanel isActive={showActionLog} />

          <Link
            href={OPERATOR_SETTINGS_PATH}
            onClick={onClose}
            className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs transition-colors hover:border-orange-500/40 hover:bg-orange-500/5 dark:border-white/10"
          >
            <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
              <SlidersHorizontal
                className="h-4 w-4 text-orange-500"
                aria-hidden="true"
              />
              Ajustar o que o TimeBot pode fazer sozinho
            </span>
            <ArrowUpRight
              className="size-3.5 shrink-0 text-neutral-400"
              aria-hidden="true"
            />
          </Link>
        </DialogContent>
      </Dialog>
    </div>
  );
}
