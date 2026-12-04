"use client";

/**
 * Composable Attachments primitives inspired by
 * `elements.ai-sdk.dev/components/attachments`.
 *
 * Supports `inline` (compact composer chips), `grid` (rich message thumbnails),
 * and `list` (detailed rows), with automatic media-type detection, accessible
 * remove triggers, and a built-in lightbox dialog for attached images.
 */

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  CalendarDays,
  Expand,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from "lucide-react";
import { createContext, useContext, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type AttachmentKind,
  formatAttachmentSize,
  type MessageAttachmentMeta,
} from "@/lib/ai/attachments";
import { cn } from "@/lib/utils";

export type AttachmentsVariant = "inline" | "grid" | "list";

export interface AttachmentData extends MessageAttachmentMeta {
  previewUrl?: string;
  status?: "processing" | "ready" | "error";
  error?: string;
}

const AttachmentsVariantContext = createContext<AttachmentsVariant>("inline");

interface AttachmentItemContextValue {
  data: AttachmentData;
  variant: AttachmentsVariant;
  onRemove?: () => void;
  onPreview?: () => void;
}

const AttachmentItemContext = createContext<AttachmentItemContextValue | null>(
  null,
);

function useAttachmentItem(): AttachmentItemContextValue {
  const ctx = useContext(AttachmentItemContext);
  if (!ctx) {
    throw new Error(
      "Attachment subcomponents must be rendered inside <Attachment>.",
    );
  }
  return ctx;
}

function getKindIcon(kind: AttachmentKind): React.ReactNode {
  switch (kind) {
    case "image":
      return <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />;
    case "spreadsheet":
      return <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />;
    case "calendar":
      return <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />;
    default:
      return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

function getKindAccentClass(kind: AttachmentKind): string {
  switch (kind) {
    case "image":
      return "bg-orange-500/12 text-orange-700 dark:text-orange-300";
    case "spreadsheet":
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300";
    case "calendar":
      return "bg-blue-500/12 text-blue-700 dark:text-blue-300";
    default:
      return "bg-neutral-500/12 text-neutral-700 dark:text-neutral-300";
  }
}

export interface AttachmentsProps {
  variant?: AttachmentsVariant;
  className?: string;
  children: React.ReactNode;
}

export function Attachments({
  variant = "inline",
  className,
  children,
}: AttachmentsProps) {
  return (
    <AttachmentsVariantContext.Provider value={variant}>
      <ul
        aria-label="Arquivos anexados"
        className={cn(
          variant === "inline" && "flex flex-wrap items-center gap-1.5",
          variant === "grid" && "grid grid-cols-2 gap-2 sm:grid-cols-3",
          variant === "list" && "flex flex-col gap-1.5",
          className,
        )}
      >
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ul>
    </AttachmentsVariantContext.Provider>
  );
}

export interface AttachmentProps {
  data: AttachmentData;
  onRemove?: () => void;
  className?: string;
  children: React.ReactNode;
}

export function Attachment({
  data,
  onRemove,
  className,
  children,
}: AttachmentProps) {
  const variant = useContext(AttachmentsVariantContext);
  const prefersReducedMotion = useReducedMotion();
  const [previewOpen, setPreviewOpen] = useState(false);

  const canLightbox = Boolean(data.kind === "image" && data.previewUrl);

  const value = useMemo<AttachmentItemContextValue>(
    () => ({
      data,
      variant,
      onRemove,
      onPreview: canLightbox ? () => setPreviewOpen(true) : undefined,
    }),
    [canLightbox, data, onRemove, variant],
  );

  const isError = data.status === "error";

  return (
    <AttachmentItemContext.Provider value={value}>
      <motion.li
        layout={!prefersReducedMotion}
        initial={
          prefersReducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 4 }
        }
        animate={
          prefersReducedMotion ? undefined : { opacity: 1, scale: 1, y: 0 }
        }
        exit={
          prefersReducedMotion ? undefined : { opacity: 0, scale: 0.95, y: 2 }
        }
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className={cn(
          "group/attachment relative list-none overflow-hidden border transition-colors",
          isError
            ? "border-red-500/40 bg-red-500/10"
            : "border-border/70 bg-background/90 dark:border-white/10 dark:bg-neutral-900/90",
          variant === "inline" &&
            "inline-flex max-w-[230px] items-center gap-2 rounded-xl py-1 pr-1.5 pl-1.5",
          variant === "grid" && "flex flex-col rounded-xl",
          variant === "list" &&
            "flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2",
          className,
        )}
      >
        {children}
      </motion.li>

      {canLightbox && data.previewUrl && (
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogContent className="z-[10002] max-w-2xl overflow-hidden">
            <DialogHeader>
              <DialogTitle className="truncate font-sora text-sm">
                {data.name}
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] tabular-nums">
                {formatAttachmentSize(data.size)}
                {data.summary ? ` · ${data.summary}` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[70vh] items-center justify-center overflow-auto rounded-xl border border-border/60 bg-neutral-950/90 p-2 dark:border-white/10">
              {/* biome-ignore lint/performance/noImgElement: client-local base64 data URL preview */}
              <img
                src={data.previewUrl}
                alt={`Prévia de ${data.name}`}
                className="max-h-[64vh] w-auto rounded-lg object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </AttachmentItemContext.Provider>
  );
}

export interface AttachmentPreviewProps {
  className?: string;
}

export function AttachmentPreview({ className }: AttachmentPreviewProps) {
  const { data, variant, onPreview } = useAttachmentItem();
  const isProcessing = data.status === "processing";
  const isError = data.status === "error";

  if (variant === "grid") {
    return (
      <div
        className={cn(
          "relative flex h-24 w-full items-center justify-center overflow-hidden bg-neutral-100/80 dark:bg-neutral-950/80",
          className,
        )}
      >
        {data.kind === "image" && data.previewUrl ? (
          <button
            type="button"
            onClick={onPreview}
            aria-label={`Ampliar imagem ${data.name}`}
            className="group/img relative h-full w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            {/* biome-ignore lint/performance/noImgElement: client-local base64 data URL thumbnail */}
            <img
              src={data.previewUrl}
              alt={data.name}
              className="h-full w-full object-cover transition-transform duration-200 group-hover/img:scale-105"
            />
            <span className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-neutral-950/75 text-white opacity-0 transition-opacity group-hover/img:opacity-100">
              <Expand className="h-3 w-3" aria-hidden="true" />
            </span>
          </button>
        ) : (
          <span
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-xl",
              isError
                ? "bg-red-500/15 text-red-600 dark:text-red-400"
                : getKindAccentClass(data.kind),
            )}
          >
            {isProcessing ? (
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : isError ? (
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
            ) : (
              getKindIcon(data.kind)
            )}
          </span>
        )}
      </div>
    );
  }

  return (
    <span
      className={cn(
        "relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg",
        isError
          ? "bg-red-500/15 text-red-600 dark:text-red-400"
          : getKindAccentClass(data.kind),
        className,
      )}
    >
      {isProcessing ? (
        <Loader2
          className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : isError ? (
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
      ) : data.kind === "image" && data.previewUrl ? (
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Ampliar imagem ${data.name}`}
          className="h-full w-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
        >
          {/* biome-ignore lint/performance/noImgElement: client-local base64 data URL thumbnail */}
          <img
            src={data.previewUrl}
            alt={data.name}
            className="h-full w-full object-cover"
          />
        </button>
      ) : (
        getKindIcon(data.kind)
      )}
    </span>
  );
}

export interface AttachmentInfoProps {
  showMeta?: boolean;
  className?: string;
}

export function AttachmentInfo({
  showMeta = true,
  className,
}: AttachmentInfoProps) {
  const { data, variant } = useAttachmentItem();
  const isError = data.status === "error";

  const metaLine = isError
    ? (data.error ?? "Erro ao ler arquivo")
    : data.status === "processing"
      ? "Processando…"
      : data.summary
        ? `${data.summary} · ${formatAttachmentSize(data.size)}`
        : formatAttachmentSize(data.size);

  return (
    <div
      className={cn(
        "min-w-0 flex-1",
        variant === "grid" && "px-2.5 py-2",
        className,
      )}
    >
      <p
        className="truncate font-medium text-[11px] text-foreground leading-tight"
        title={data.name}
      >
        {data.name}
      </p>
      {showMeta && (
        <p
          className={cn(
            "mt-0.5 truncate font-mono text-[9.5px] tabular-nums",
            isError
              ? "text-red-600 dark:text-red-400"
              : "text-neutral-500 dark:text-neutral-400",
          )}
          title={metaLine}
        >
          {metaLine}
        </p>
      )}
    </div>
  );
}

export interface AttachmentRemoveProps {
  label?: string;
  className?: string;
}

export function AttachmentRemove({ label, className }: AttachmentRemoveProps) {
  const { data, variant, onRemove } = useAttachmentItem();
  if (!onRemove) return null;

  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={label ?? `Remover anexo ${data.name}`}
      className={cn(
        "inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-200/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 dark:text-neutral-400 dark:hover:bg-white/10",
        variant === "grid" &&
          "absolute top-1.5 right-1.5 bg-neutral-950/70 text-white hover:bg-neutral-950 hover:text-white",
        className,
      )}
    >
      <X className="h-3 w-3" aria-hidden="true" />
    </button>
  );
}
